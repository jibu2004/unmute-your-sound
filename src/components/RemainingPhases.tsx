import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Circle, Headphones, Play, Target } from "lucide-react";
import type { FullAnalysis } from "@/lib/analysis-types";
import { getTrackAudioUrl } from "@/lib/analysis.functions";
import { TrackScrubber, formatTime } from "@/components/TrackScrubber";
import { Button } from "@/components/ui/button";
import { DiagnosticCard } from "@/components/ui/diagnostic-card";
import { FindingReveal } from "@/components/ui/finding-reveal";
import { StatusPill } from "@/components/ui/status-pill";

// Older reports can contain ambiguous 0–1 scores; never present 1 as 1/100 or inflate it to 100.
const score = (value: number) => Number.isFinite(value) && value >= 2 && value <= 100 ? value : null;
const scoreText = (value: number) => score(value) == null ? "Unscored" : `${Math.round(value)} / 100`;
const clamp = (value: number) => score(value) ?? 0;

function PhaseFrame({ number, name, children }: { number: string; name: string; children: React.ReactNode }) {
  return <div className="space-y-7 bg-surface-base text-text-lcd">
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-surface-border pb-5">
      <div><p className="font-mono text-[11px] uppercase text-accent-cyan">{number} / {name}</p><h2 className="mt-2 text-2xl font-semibold md:text-3xl">{name}</h2></div>
      <StatusPill tone="cyan">AI INTERPRETATION</StatusPill>
    </header>
    {children}
  </div>;
}

function Readout({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return <div className="border-b border-surface-border py-3 last:border-0"><p className="font-mono text-[10px] uppercase text-text-muted-steel">{label}</p><p className="mt-1 break-words font-mono text-lg text-text-lcd">{value} {unit && <span className="text-xs text-text-muted-steel">{unit}</span>}</p></div>;
}

function SignalBar({ value, amber = false }: { value: number; amber?: boolean }) {
  return <div role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score(value) == null ? undefined : Math.round(clamp(value))} aria-valuetext={scoreText(value)} className="h-1.5 w-full bg-surface-border"><div className={`h-full ${amber ? "bg-accent-amber" : "bg-accent-cyan"}`} style={{ width: `${clamp(value)}%` }} /></div>;
}

type Win = { start: number; end: number };
const primaryKey = (id: string | null) => `unmute:primary-hook:${id ?? "local"}`;
export type PrimaryHook = Win & { source: "A" | "B"; mode?: "single" | "ab"; arc?: Win };
export function readPrimaryHook(trackId: string | null): PrimaryHook | null {
  if (typeof window === "undefined") return null;
  try { const v = sessionStorage.getItem(primaryKey(trackId)); return v ? JSON.parse(v) : null; } catch { return null; }
}

/** Downstream phases follow the producer-confirmed hook for this track. */
export function usePrimaryHook(trackId: string | null) {
  const [p, setP] = useState<PrimaryHook | null>(null);
  useEffect(() => {
    setP(readPrimaryHook(trackId));
    const on = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.trackId === trackId) setP(readPrimaryHook(trackId)); };
    window.addEventListener("unmute:primary-hook", on);
    return () => window.removeEventListener("unmute:primary-hook", on);
  }, [trackId]);
  return p;
}
const modeKey = (id: string | null) => `unmute:hook-mode:${id ?? "local"}`;
const arcKey = (id: string | null) => `unmute:hook-arc:${id ?? "local"}`;

type Env = { env: Float32Array; rate: number; mean: number };
const envMean = (r: Env, a: number, b: number) => { const i = Math.max(0, Math.floor(a * r.rate)), j = Math.min(r.env.length, Math.ceil(b * r.rate)); if (j <= i) return 0; let s = 0; for (let k = i; k < j; k++) s += r.env[k]; return s / (j - i); };
/** Strongest energy rise (phrase-boundary onset) in [t-back, t+fwd], snapped to the bar grid when tempo is known. */
function snapToOnset(r: Env, t: number, back: number, fwd: number, bpm: number | null) {
  const rise = (x: number) => (envMean(r, x, x + 1) - envMean(r, x - 1.5, x)) / (r.mean || 1);
  let best = t, bestV = rise(t) * 1.15;
  for (let x = Math.max(1.5, t - back); x <= t + fwd; x += 0.1) { const v = rise(x); if (v > bestV) { bestV = v; best = x; } }
  if (bpm && bpm > 0) { const bar = 240 / bpm; const fine = 60 / bpm; let s = best; for (let x = best - fine; x <= best + fine; x += 0.05) if (rise(x) > rise(s)) s = x; best = s; void bar; }
  return Math.round(best * 10) / 10;
}

export function HookPhase({ result, trackId, trackTitle, durationSeconds, measured = false, bpm = null }: { result: FullAnalysis; trackId: string | null; trackTitle: string; durationSeconds: number | null; measured?: boolean; bpm?: number | null }) {
  const { hook } = result;
  const telemetry = result.telemetry;
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(trackId));
  const [expanded, setExpanded] = useState(false);
  const total = durationSeconds || Math.max(hook.endSec + 20, 120);
  const [rms, setRms] = useState<Env | null>(null);
  const rawLen = Math.max(3, hook.endSec - hook.startSec);
  // Candidate A starts on the phrase-boundary onset, not mid-phrase.
  const detectedA: Win = useMemo(() => {
    if (!rms) return { start: hook.startSec, end: hook.endSec };
    const st = snapToOnset(rms, hook.startSec, 35, 2, bpm);
    return { start: st, end: Math.min(total, st + rawLen) };
  }, [rms, hook.startSec, hook.endSec, bpm, total, rawLen]);
  // Breakdown detection: in the back half, the strongest point where the band drops out (energy falls) and stays low-ish for 15 s.
  const breakdown: Win | null = useMemo(() => {
    if (!rms) return null;
    let best = -1, bestDrop = 3;
    // Skip the ending fade: the full 31 s arc plus a 10 s tail must fit, and the drop must follow a loud passage and keep a real vocal level.
    for (let x = Math.max(12, total * 0.5); x + 41 <= total; x += 0.5) {
      const before = envMean(rms, x - 12, x), after = envMean(rms, x, x + 15);
      if (before <= 0 || after <= 0 || before < rms.mean || after < rms.mean * 0.35) continue;
      const drop = 20 * Math.log10(before / after);
      if (drop > bestDrop) { bestDrop = drop; best = x; }
    }
    if (best < 0) return null;
    const st = Math.round(best * 2) / 2;
    return { start: st, end: Math.min(total, st + 31) };
  }, [rms, total]);
  const [single, setSingle] = useState<boolean | null>(null);
  const [arc, setArc] = useState<Win | null>(null);
  const arcTouched = useRef(false);
  useEffect(() => {
    try {
      const m = sessionStorage.getItem(modeKey(trackId)); if (m) setSingle(m === "single");
      const a = sessionStorage.getItem(arcKey(trackId)); if (a) { arcTouched.current = true; setArc(JSON.parse(a)); }
    } catch { /* ignore */ }
  }, [trackId]);
  useEffect(() => { if (single === null && rms) setSingle(breakdown != null); }, [single, rms, breakdown]);
  useEffect(() => {
    if (arcTouched.current) return;
    const src = breakdown ?? detectedA;
    setArc({ start: src.start, end: Math.min(total, src.start + 31) });
  }, [breakdown, detectedA, total]);
  const isSingle = single === true && arc != null;
  const candA: Win = isSingle ? arc! : detectedA;
  const persistArc = (w: Win) => { arcTouched.current = true; setArc(w); try { sessionStorage.setItem(arcKey(trackId), JSON.stringify(w)); } catch { /* ignore */ } };
  const setMode = (v: boolean) => { setSingle(v); bTouched.current = false; try { sessionStorage.setItem(modeKey(trackId), v ? "single" : "ab"); } catch { /* ignore */ } };
  const [candB, setCandB] = useState<Win>({ start: 0, end: 0 });
  const bTouched = useRef(false);
  const [active, setActive] = useState<"A" | "B">("A");
  const [primary, setPrimary] = useState<PrimaryHook | null>(null);

  useEffect(() => { const p = readPrimaryHook(trackId); if (p) { setPrimary(p); if (p.source === "B") { bTouched.current = true; setCandB({ start: p.start, end: p.end }); } } }, [trackId]);
  // Candidate B: strongest chorus-like window in the first half that does not overlap A.
  useEffect(() => {
    if (bTouched.current) return;
    if (isSingle) { setCandB({ start: candA.start, end: Math.min(total, candA.start + 15) }); return; }
    const len = candA.end - candA.start;
    const fallbackStart = candA.start > total / 2 ? Math.min(25, Math.max(0, total / 4)) : Math.min(total - len, candA.end + 10);
    if (!rms) { setCandB({ start: fallbackStart, end: Math.min(total, fallbackStart + len) }); return; }
    let bestS = fallbackStart, bestV = -Infinity;
    for (let x = 8; x + len <= Math.max(total / 2, 8 + len); x += 0.5) {
      if (x < candA.end && x + len > candA.start) continue;
      const v = envMean(rms, x, x + len) / (rms.mean || 1) + 0.5 * (envMean(rms, x, x + 2) - envMean(rms, x - 4, x)) / (rms.mean || 1);
      if (v > bestV) { bestV = v; bestS = x; }
    }
    const st = snapToOnset(rms, bestS, 6, 2, bpm);
    setCandB({ start: st, end: Math.min(total, st + len) });
  }, [rms, candA.start, candA.end, total, bpm, isSingle]);
  useEffect(() => {
    if (!trackId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    getTrackAudioUrl({ data: { trackId } }).then(s => { if (!cancelled) setAudioUrl(s.url); }).catch(() => {}).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [trackId]);
  // Measured energy: decode the recording once and build a 10 Hz RMS envelope.
  useEffect(() => {
    if (!audioUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const buf = await (await fetch(audioUrl)).arrayBuffer();
        const ctx = new OfflineAudioContext(1, 1, 44100);
        const audio = await ctx.decodeAudioData(buf);
        const ch = audio.getChannelData(0); const hop = Math.floor(audio.sampleRate / 10);
        const env = new Float32Array(Math.floor(ch.length / hop)); let sum = 0;
        for (let i = 0; i < env.length; i++) { let s = 0; for (let j = i * hop; j < (i + 1) * hop; j++) s += ch[j] * ch[j]; env[i] = Math.sqrt(s / hop); sum += env[i]; }
        if (!cancelled) setRms({ env, rate: 10, mean: sum / Math.max(1, env.length) });
      } catch { /* energy readout stays blank */ }
    })();
    return () => { cancelled = true; };
  }, [audioUrl]);

  const win = active === "A" ? candA : candB;
  const { start, end } = win;
  const length = Math.max(0, end - start);
  const pacing = start <= 15 ? "Instant — lands inside the first 15 s" : start <= 30 ? "Fast — inside the 30 s skip window" : start <= 60 ? "Moderate — after the 30 s skip window" : "Late — listeners may skip before it arrives";
  const fit15 = length <= 15 ? "Fits a 15 s clip" : `Needs trimming by ${Math.round(length - 15)} s`;
  const fit30 = length <= 30 ? (length >= 7 ? "Fits a 30 s clip" : "Too short to carry 30 s") : `Needs trimming by ${Math.round(length - 30)} s`;
  const energyOf = (w: Win) => {
    if (!rms || rms.mean <= 0) return null;
    const a = Math.floor(w.start * rms.rate), b = Math.min(rms.env.length, Math.ceil(w.end * rms.rate));
    if (b <= a) return null; let s = 0; for (let i = a; i < b; i++) s += rms.env[i];
    return 20 * Math.log10((s / (b - a)) / rms.mean);
  };
  const energy = energyOf(win);
  const energyText = energy == null ? "--" : `${energy >= 0 ? "+" : ""}${energy.toFixed(1)} dB`;
  const isPrimary = primary != null && Math.abs(primary.start - start) < 0.3 && Math.abs(primary.end - end) < 0.3;
  const lift = rms ? 20 * Math.log10((envMean(rms, start, Math.min(end, start + 4)) || 1e-9) / (envMean(rms, Math.max(0, start - 6), start) || 1e-9)) : null;
  const liftText = lift == null || !isFinite(lift) ? "--" : `${lift >= 0 ? "+" : ""}${lift.toFixed(1)} dB`;
  const beat = bpm ? 60 / bpm : null;
  const tempoAlign = beat ? (() => { const off = (start % (beat * 4)) / beat; const d = Math.min(off, 4 - off); return d < 0.25 ? "On the bar downbeat" : `${d.toFixed(1)} beats off the bar`; })() : "-- (tempo not measured)";
  const lengthBars = beat ? `${(length / (beat * 4)).toFixed(1)} bars` : null;
  const setBStart = (v: number) => { bTouched.current = true; setActive("B"); setCandB(b => ({ start: Math.min(v, b.end - 3), end: b.end })); };
  const setBEnd = (v: number) => { bTouched.current = true; setActive("B"); setCandB(b => ({ start: b.start, end: Math.max(v, b.start + 3) })); };
  const commit = () => {
    const p: PrimaryHook = { start, end, source: active, mode: isSingle ? "single" : "ab", arc: isSingle ? candA : undefined };
    setPrimary(p);
    try { sessionStorage.setItem(primaryKey(trackId), JSON.stringify(p)); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("unmute:primary-hook", { detail: { trackId, ...p } }));
  };
  const toggle = (k: "A" | "B", label: string) => <button type="button" aria-pressed={active === k} onClick={() => setActive(k)}
    className={`flex-1 border px-3 py-3 text-left font-mono text-[11px] uppercase transition-colors ${active === k ? "border-accent-cyan bg-accent-cyan/10 text-accent-cyan" : "border-surface-border bg-surface-panel text-text-muted-steel hover:text-text-lcd"}`}>
    <span className="flex items-center gap-2"><Headphones className="h-3.5 w-3.5" />Audition {k} · {label}</span>
    <span className="mt-1 block text-[10px] text-text-muted-steel">{formatTime(k === "A" ? candA.start : candB.start)}–{formatTime(k === "A" ? candA.end : candB.end)}{primary?.source === k ? " · primary" : ""}</span></button>;

  return <PhaseFrame number="02" name="Hook Analysis">
    <DiagnosticCard label="UNMUTE / HOOK A/B AUDITION" status={`AUDITIONING ${active}`} primaryLabel="Track transport" secondaryLabel="Candidate readout"
      primary={<><div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {isSingle ? <StatusPill tone="amber">Single-Hook Structure: Breakdown Vocal Payoff</StatusPill> : <StatusPill>A/B Structure: Detected vs Custom</StatusPill>}
          <Button size="sm" variant="ghost" onClick={() => setMode(!isSingle)}>{isSingle ? "Switch to A/B mode" : "Single-Hook mode"}</Button>
        </div>
        {isSingle && <div className="mb-4 border border-surface-border bg-surface-panel p-4">
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase text-accent-amber"><Target className="h-3.5 w-3.5" /> Candidate A · breakdown arc{breakdown ? ` · band drop found at ${formatTime(breakdown.start)}` : " · no clear band drop found, set it by ear"}</p>
          <label className="mt-3 block font-mono text-[10px] uppercase text-text-muted-steel">Start · {formatTime(candA.start)}
            <input type="range" min={0} max={Math.max(1, total - 3)} step={0.5} value={candA.start} onChange={e => { const v = Number(e.target.value); const len = candA.end - candA.start; persistArc({ start: v, end: Math.min(total, v + len) }); bTouched.current = false; setActive("A"); }} className="mt-2 w-full accent-[var(--studio-amber)]" aria-label="Candidate A start" /></label>
          <label className="mt-3 block font-mono text-[10px] uppercase text-text-muted-steel">End · {formatTime(candA.end)}
            <input type="range" min={3} max={total} step={0.5} value={candA.end} onChange={e => { persistArc({ start: candA.start, end: Math.max(Number(e.target.value), candA.start + 3) }); setActive("A"); }} className="mt-2 w-full accent-[var(--studio-amber)]" aria-label="Candidate A end" /></label>
        </div>}
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">{toggle("A", isSingle ? "Full Musical Arc" : "AI Detected")}{toggle("B", isSingle ? "Punchy 15s Cut" : "Producer Custom")}</div>
        <TrackScrubber key={active} audioUrl={audioUrl} loading={loading} hookStart={start} hookEnd={end} fallbackDuration={total} seedLabel={trackTitle + hook.hookLine} emptyMessage="Audio is unavailable for this recording." />
        <div className="mt-6 border border-surface-border bg-surface-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="flex items-center gap-2 font-mono text-[11px] uppercase text-accent-amber"><Target className="h-3.5 w-3.5" /> Candidate B window{isSingle ? " · 15 s cut of the arc" : ""}</p><Button size="sm" variant="ghost" onClick={() => { bTouched.current = true; setCandB(isSingle ? { start: candA.start, end: Math.min(total, candA.start + 15) } : candA); }}>{isSingle ? "Reset to first 15 s" : "Copy A"}</Button></div>
          <label className="mt-4 block font-mono text-[10px] uppercase text-text-muted-steel">Start · {formatTime(candB.start)}
            <input type="range" min={0} max={Math.max(1, total - 3)} step={0.5} value={candB.start} onChange={e => setBStart(Number(e.target.value))} className="mt-2 w-full accent-[var(--studio-amber)]" aria-label="Candidate B start" /></label>
          <label className="mt-3 block font-mono text-[10px] uppercase text-text-muted-steel">End · {formatTime(candB.end)}
            <input type="range" min={3} max={total} step={0.5} value={candB.end} onChange={e => setBEnd(Number(e.target.value))} className="mt-2 w-full accent-[var(--studio-amber)]" aria-label="Candidate B end" /></label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={commit} disabled={isPrimary}>{isPrimary ? <><Check className="h-4 w-4" /> Primary Hook Active</> : <>Set {active} as Primary Hook</>}</Button>
          {primary && <StatusPill tone="amber">PRIMARY / {primary.source} · {formatTime(primary.start)}–{formatTime(primary.end)}</StatusPill>}
        </div></>}
      secondary={<><StatusPill tone="cyan">AUDITIONING {active}</StatusPill>
        {isSingle && <p className="mt-3 border border-accent-amber/40 p-3 text-xs text-text-lcd">{active === "A" ? `Full arrangement pacing: the payoff arrives at ${formatTime(start)} (${Math.round(start / Math.max(1, total) * 100)}% through the track) and runs ${Math.round(length)} s — built for full-track streaming listeners who stay to the climax.` : length <= 15 ? `Short-form check: ${Math.round(length)} s cut fits a 15 s TikTok / Reels clip and opens straight on the vocal drop.` : `Short-form check: ${Math.round(length)} s is over the 15 s clip limit — trim ${Math.round(length - 15)} s.`}</p>}
        <Readout label="Arrival · measured from window" value={formatTime(start)} /><p className="text-xs text-text-muted-steel">{pacing}</p>
        <Readout label="Length" value={`${Math.round(length)} s${lengthBars ? ` · ${lengthBars}` : ""}`} />
        <Readout label="Tempo alignment · measured" value={tempoAlign} />
        <Readout label="Entry lift vs previous 6 s · measured" value={liftText} />
        <Readout label="TikTok / Reels 15 s" value={fit15} />
        <Readout label="TikTok / Reels 30 s" value={fit30} />
        <Readout label="Energy vs track average · measured" value={energyText} />
        {active === "A" ? <><Readout label="Hook potential · AI estimate" value={scoreText(hook.hookScore)} /><SignalBar value={hook.hookScore} amber />
          <Readout label="Replay potential · AI estimate" value={scoreText(hook.replayPotential)} /><SignalBar value={hook.replayPotential} /></>
          : <p className="mt-3 text-xs text-text-muted-steel">AI scores apply to Candidate A only. Re-run analysis to score a custom window.</p>}
        {telemetry && <div className="mt-5 border-t border-surface-border pt-4"><StatusPill tone="amber">{measured ? "LEVEL SEGMENT" : "ARRANGEMENT"} / {telemetry.critical_flag.timestamp}</StatusPill><p className="mt-3 text-sm text-text-lcd">{telemetry.critical_flag.headline}</p><p className="mt-2 text-sm text-text-muted-steel">{telemetry.critical_flag.tactical_action}</p></div>}</>}
    />
    <FindingReveal category={`CANDIDATE ${active} / ${formatTime(start)}–${formatTime(end)}`} takeaway={active === "A" ? hook.hookLine || pacing : pacing} explanation={`${hook.reason} Candidate A is the section whose harmony repeats most strongly later in the song, weighted by sustained energy. Arrival, length, clip fit and energy are calculated in your browser from the window shown; hook and replay scores are AI assessments of Candidate A, not listener data.`} expanded={expanded} onExpandedChange={setExpanded} />
  </PhaseFrame>;
}

type AnchorKind = "audience" | "platforms" | "improvements" | "consistency";
function HookAnchor({ trackId, kind }: { trackId?: string | null; kind: AnchorKind }) {
  const p = usePrimaryHook(trackId ?? null);
  if (!p) return <p className="mb-4 border border-surface-border p-3 font-mono text-[10px] uppercase text-text-muted-steel">No primary hook confirmed yet · set one in Phase 2 to anchor this advice</p>;
  const arc = p.arc ?? { start: p.start, end: p.end };
  const t = formatTime(arc.start), te = formatTime(arc.end), cut = `${formatTime(arc.start)}–${formatTime(Math.min(arc.end, arc.start + 15))}`;
  const single = p.mode === "single";
  const text: Record<AnchorKind, string> = single ? {
    audience: `Retention plan: everything before ${t} must keep listeners in the track long enough to reach the breakdown payoff (${t}–${te}). Use the intro and verses to build anticipation; listeners who arrive via the short clip already know the payoff and will wait for it.`,
    platforms: `Short-form: post the ${cut} vocal-drop cut on TikTok / Reels / Shorts. Streaming: pitch the full arc ${t}–${te} as the climax, and consider a radio/edit version that reaches ${t} sooner.`,
    improvements: `Mix focus at ${t}: make the instrument drop clean and abrupt, keep the lead vocal dry and forward, automate reverb/delay throws on the chant tails, and check the vocal level against the dense section before it so the drop feels like contrast, not a level dip.`,
    consistency: `Release strategy: tease the ${cut} cut before release, lead every promo asset with the ${t} vocal moment, and caption around "wait for ${t}" to pull short-form listeners into the full track.`,
  } : {
    audience: `Retention plan anchored to the primary hook at ${t}–${te}: make sure listeners reach it before the 30 s skip window where possible.`,
    platforms: `Use ${cut} as the short-form clip and the full ${t}–${te} window for streaming previews.`,
    improvements: `Prioritise mix decisions around ${t}–${te}: this is the moment the track is judged on.`,
    consistency: `Build teasers and promo assets around the ${t}–${te} hook.`,
  };
  return <div className="mb-4 border border-accent-amber/40 bg-surface-panel p-4">
    <StatusPill tone="amber">{single ? "ANCHORED / BREAKDOWN VOCAL PAYOFF" : "ANCHORED / PRIMARY HOOK"} · {t}–{te}</StatusPill>
    <p className="mt-3 text-sm leading-relaxed text-text-lcd">{text[kind]}</p>
    <p className="mt-2 text-[11px] text-text-muted-steel">Guidance follows the hook you confirmed in Phase 2; it is advice, not measured listener data.</p>
  </div>;
}

export function AudiencePhase({ result, trackId }: { result: FullAnalysis; trackId?: string | null }) {
  const { audience } = result;
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const cluster = audience.clusters[selected];
  return <PhaseFrame number="03" name="Audience Analysis">
    <HookAnchor trackId={trackId} kind="audience" />
    <DiagnosticCard label="UNMUTE / LISTENER MAP" status="PREDICTIVE" primaryLabel="Listener clusters" secondaryLabel="Selected listener profile"
      primary={<><p className="mb-5 font-mono text-xs uppercase text-text-muted-steel">Listener affinities / AI estimates</p><div className="space-y-2">{audience.clusters.map((item, i) => <Button key={`${item.name}-${i}`} type="button" variant="ghost" aria-pressed={selected === i} onClick={() => { setSelected(i); setExpanded(false); }} className={`h-auto w-full flex-col items-stretch gap-3 rounded-sm border p-4 text-left hover:bg-surface-border ${selected === i ? "border-accent-cyan bg-accent-cyan/5" : "border-surface-border"}`}><span className="flex w-full items-center justify-between gap-3 text-text-lcd"><span className="min-w-0 whitespace-normal text-sm">{item.name}</span><span className="shrink-0 font-mono text-xs text-text-muted-steel">{scoreText(item.affinity)}</span></span><SignalBar value={item.affinity} amber={selected === i} /></Button>)}</div>{!audience.clusters.length && <p className="text-sm text-text-muted-steel">No listener clusters in this report.</p>}</>}
      secondary={<><StatusPill>AI PREDICTION / NOT AUDIENCE DATA</StatusPill><Readout label="Selected listener" value={cluster?.name || audience.primaryListener || "--"} /><Readout label="Listening setting · AI suggestion" value={cluster?.ageRange || "--"} /><Readout label="Engagement estimate" value={scoreText(audience.engagementPrediction)} /><SignalBar value={audience.engagementPrediction} /><p className="mt-5 text-sm leading-relaxed text-text-muted-steel">{cluster?.description || audience.primaryListener}</p></>}
    />
     <FindingReveal category={cluster ? `LISTENER SIGNAL / ${cluster.name}` : "LISTENER SIGNAL"} takeaway={cluster?.description || audience.primaryListener} explanation={result.source === "signal-only" ? "Audience and listener behavior cannot be assessed from level measurements alone." : "These listener groups and affinity scores are AI interpretations of the recording, not measured demographics, streaming statistics, or a guarantee of engagement."} expanded={expanded} onExpandedChange={setExpanded} />
  </PhaseFrame>;
}

export function PlatformsPhase({ result, trackId }: { result: FullAnalysis; trackId?: string | null }) {
  const { platforms } = result;
  const sorted = platforms.fits.every((fit) => score(fit.score) != null) ? [...platforms.fits].sort((a, b) => b.score - a.score) : [...platforms.fits];
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const fit = sorted[selected];
  return <PhaseFrame number="04" name="Platform Fit">
    <HookAnchor trackId={trackId} kind="platforms" />
    <DiagnosticCard label="UNMUTE / DISTRIBUTION ROUTER" status="PREDICTIVE" primaryLabel="Platform ranking" secondaryLabel="Platform readout"
      primary={<><p className="mb-5 font-mono text-xs uppercase text-text-muted-steel">Platform fit / AI assessment</p><div className="space-y-2">{sorted.map((item, i) => <Button key={item.platform} type="button" variant="ghost" aria-pressed={selected === i} onClick={() => { setSelected(i); setExpanded(false); }} className={`h-auto w-full flex-col items-stretch gap-3 rounded-sm border p-4 text-left hover:bg-surface-border ${selected === i ? "border-accent-cyan bg-accent-cyan/5" : "border-surface-border"}`}><span className="flex w-full justify-between gap-3 text-sm text-text-lcd"><span className="min-w-0 whitespace-normal break-words">{item.platform}</span><span className="shrink-0 font-mono text-text-muted-steel">{scoreText(item.score)}</span></span><SignalBar value={item.score} amber={selected === i} /></Button>)}</div>{!sorted.length && <p className="text-sm text-text-muted-steel">No platform fits in this report.</p>}</>}
       secondary={<><StatusPill>AI ESTIMATE / NOT REACH DATA</StatusPill><Readout label="Selected platform" value={fit?.platform || platforms.bestPlatform || "--"} /><Readout label="Fit score · AI estimate" value={fit ? scoreText(fit.score) : "--"} /><p className="mt-5 text-sm leading-relaxed text-text-lcd">{fit?.reason || platforms.releaseStrategy}</p>{result.telemetry && <div className="mt-5 border-t border-surface-border pt-4"><Readout label={`Suggested release / ${result.telemetry.platform_fit.platform}`} value={result.telemetry.platform_fit.hook_window} /><p className="mt-2 text-sm text-text-muted-steel">{result.telemetry.platform_fit.rationale}</p></div>}<p className="mt-5 border-t border-surface-border pt-4 text-xs text-text-muted-steel">Release approach: {platforms.releaseStrategy}</p></>}
    />
     <FindingReveal category={`DISTRIBUTION / ${fit?.platform || platforms.bestPlatform}`} takeaway={fit?.reason || platforms.releaseStrategy} explanation={result.source === "signal-only" ? "No platform fit can be inferred from loudness and level changes alone." : "Platform rankings are suggestions based on this track's AI analysis. They do not measure real listeners or forecast an actual reach number; test performance with released content."} expanded={expanded} onExpandedChange={setExpanded} />
  </PhaseFrame>;
}

export function ImprovementsPhase({ result, trackId }: { result: FullAnalysis; trackId?: string | null }) {
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [reviewed, setReviewed] = useState<number[]>([]);
  const item = result.improvements[selected];
  return <PhaseFrame number="05" name="Track Improvements">
    <HookAnchor trackId={trackId} kind="improvements" />
    <DiagnosticCard label="UNMUTE / PRODUCTION QUEUE" status="REVIEW" primaryLabel="Production suggestions" secondaryLabel="Selected action"
      primary={<><p className="mb-5 font-mono text-xs uppercase text-text-muted-steel">Suggestions / select to inspect</p><div className="space-y-2">{result.improvements.map((imp, i) => <Button key={`${imp.area}-${i}`} type="button" variant="ghost" aria-pressed={selected === i} onClick={() => { setSelected(i); setExpanded(false); }} className={`h-auto w-full justify-between gap-3 whitespace-normal rounded-sm border p-4 text-left hover:bg-surface-border ${selected === i ? "border-accent-cyan bg-accent-cyan/5" : "border-surface-border"}`}><span className="flex items-center gap-3 text-sm text-text-lcd">{reviewed.includes(i) ? <Check className="h-4 w-4 shrink-0 text-accent-cyan" /> : <Circle className="h-4 w-4 shrink-0 text-text-muted-steel" />}{imp.area}</span><StatusPill tone={imp.priority === "high" ? "amber" : "neutral"}>{imp.priority.toUpperCase()}</StatusPill></Button>)}</div>{!result.improvements.length && <p className="text-sm text-text-muted-steel">No improvements suggested in this report.</p>}</>}
       secondary={<><StatusPill tone={item?.priority === "high" ? "amber" : "neutral"}>{item ? `${item.priority.toUpperCase()} PRIORITY` : "NO SUGGESTION"}</StatusPill><Readout label="Production area" value={item?.area || "--"} /><p className="mt-4 text-sm leading-relaxed text-text-lcd">{item?.suggestion}</p>{result.telemetry && <div className="mt-5 border-t border-surface-border pt-4"><StatusPill tone="amber">PIT WALL / {result.telemetry.critical_flag.timestamp}</StatusPill><p className="mt-3 text-sm text-text-lcd">{result.telemetry.critical_flag.tactical_action}</p><p className="mt-2 text-xs text-text-muted-steel">AI suggestion at an inferred section boundary.</p></div>}{item && <Button type="button" variant="outline" onClick={() => setReviewed((current) => current.includes(selected) ? current.filter((n) => n !== selected) : [...current, selected])} className="mt-7 border-surface-border text-text-lcd">{reviewed.includes(selected) ? <Check className="mr-2 h-4 w-4 text-accent-cyan" /> : <Circle className="mr-2 h-4 w-4" />}{reviewed.includes(selected) ? "Reviewed" : "Mark reviewed"}</Button>}<p className="mt-3 text-xs text-text-muted-steel">Review marks are for this session only.</p></>}
    />
     <FindingReveal category={`PRODUCTION / ${item?.area || "GUIDANCE"}`} takeaway={item?.suggestion || "No suggested action in this report."} explanation={result.source === "signal-only" ? "This is a conditional listening check based on signal levels, not a diagnosed mix fault." : "This is an AI production suggestion based on the analyzed recording. Priority reflects the model's assessment, not a measured technical fault."} expanded={expanded} onExpandedChange={setExpanded} />
  </PhaseFrame>;
}

const strategyKeys = ["releaseCadence", "uploadFrequency", "retentionTip", "growthInsight"] as const;
const strategyLabels = ["Release cadence", "Upload frequency", "Audience retention", "Growth insight"];
export function ConsistencyPhase({ result, trackId }: { result: FullAnalysis; trackId?: string | null }) {
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const current = result.consistency[strategyKeys[selected]];
  return <PhaseFrame number="06" name="Release Strategy">
    <HookAnchor trackId={trackId} kind="consistency" />
    <DiagnosticCard label="UNMUTE / RELEASE SEQUENCE" status="PLANNING" primaryLabel="Strategy steps" secondaryLabel="Selected strategy"
      primary={<><p className="mb-5 font-mono text-xs uppercase text-text-muted-steel">Choose a planning channel</p><div className="grid gap-2 sm:grid-cols-2">{strategyKeys.map((key, i) => <Button key={key} type="button" variant="ghost" aria-pressed={selected === i} onClick={() => { setSelected(i); setExpanded(false); }} className={`h-24 w-full justify-start gap-3 rounded-sm border p-4 text-left hover:bg-surface-border ${selected === i ? "border-accent-cyan bg-accent-cyan/5 text-text-lcd" : "border-surface-border text-text-muted-steel"}`}>{i === 0 ? <Play className="h-4 w-4 shrink-0" /> : i === 1 ? <Circle className="h-4 w-4 shrink-0" /> : i === 2 ? <Headphones className="h-4 w-4 shrink-0" /> : <Target className="h-4 w-4 shrink-0" />}<span className="whitespace-normal text-sm">{strategyLabels[i]}</span></Button>)}</div></>}
      secondary={<><StatusPill>AI SUGGESTION / NOT FORECAST</StatusPill><Readout label="Selected channel" value={strategyLabels[selected]} /><p className="mt-5 text-base leading-relaxed text-text-lcd">{current}</p><p className="mt-6 border-t border-surface-border pt-4 text-xs text-text-muted-steel">A release plan to test and adapt, not a predicted outcome.</p></>}
    />
     <FindingReveal category={`STRATEGY / ${strategyLabels[selected].toUpperCase()}`} takeaway={current} explanation={result.source === "signal-only" ? "Signal measurements cannot establish release strategy or audience response." : "This recommendation is generated from the track's analysis and available artist context. It is not based on measured campaign results; adapt it to your own resources and audience feedback."} expanded={expanded} onExpandedChange={setExpanded} />
  </PhaseFrame>;
}
