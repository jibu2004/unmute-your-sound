import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Circle, Copy, Download, Play, Square } from "lucide-react";
import { toast } from "sonner";
import type { FullAnalysis } from "@/lib/analysis-types";
import type { AudioMetrics } from "@/lib/audio-metrics";
import { resolveTrackAudioUrl } from "@/lib/track-audio";
import { formatTime } from "@/components/TrackScrubber";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { HandoverReport } from "@/components/HandoverReport";
import { usePrimaryHook, readSections, type PrimaryHook } from "@/components/RemainingPhases";

type Sec = { label: string; startSec: number; endSec: number };

/** Rule-based tools for Phases 3–6. Every number here is derived from the confirmed hook and tagged sections, never measured listener data. */

function useSections(trackId: string | null) {
  const [secs, setSecs] = useState<Sec[]>([]);
  useEffect(() => {
    const load = () => setSecs(readSections(trackId));
    load();
    const on = (e: Event) => { if ((e as CustomEvent).detail?.trackId === trackId) load(); };
    window.addEventListener("unmute:sections", on);
    return () => window.removeEventListener("unmute:sections", on);
  }, [trackId]);
  return secs;
}

/** One shared preview player for the whole page, so previews never overlap or keep playing unseen. */
type PreviewState = { key: string | null; at: number | null };
const preview = { audio: null as HTMLAudioElement | null, trackId: null as string | null, timer: 0, token: 0, state: { key: null, at: null } as PreviewState, subs: new Set<(s: PreviewState) => void>() };
const emit = (s: PreviewState) => { preview.state = s; preview.subs.forEach(f => f(s)); };
export function stopPreview() {
  preview.token++;
  if (preview.timer) clearTimeout(preview.timer);
  preview.timer = 0;
  try { preview.audio?.pause(); } catch { /* ignore */ }
  if (preview.state.key !== null) emit({ key: null, at: null });
}
async function playPreview(trackId: string, key: string, t: number, len: number) {
  stopPreview();
  const token = preview.token;
  try {
    if (!preview.audio || preview.trackId !== trackId) {
      const { url } = await resolveTrackAudioUrl(trackId);
      if (!url) throw new Error("no url");
      if (token !== preview.token) return;
      preview.audio?.pause();
      preview.audio = new Audio(url); preview.trackId = trackId;
      preview.audio.addEventListener("ended", stopPreview);
    }
    const a = preview.audio;
    a.currentTime = Math.max(0, t);
    await a.play();
    if (token !== preview.token) { a.pause(); return; }
    emit({ key, at: t });
    preview.timer = window.setTimeout(stopPreview, len * 1000);
  } catch (e) {
    if (token === preview.token && !(e instanceof DOMException && e.name === "AbortError")) toast.error("Could not play this moment.");
  }
}
function usePreviewState() {
  const [s, setS] = useState<PreviewState>(preview.state);
  useEffect(() => { preview.subs.add(setS); return () => { preview.subs.delete(setS); }; }, []);
  return s;
}

function useJumpPlayer(trackId: string | null, scope: string) {
  const state = usePreviewState();
  // Stop on unmount (phase switch) and when the tab is hidden.
  useEffect(() => {
    const vis = () => { if (document.hidden) stopPreview(); };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); if (preview.state.key?.startsWith(scope + ":")) stopPreview(); };
  }, [scope]);
  const jump = (id: string, t: number, len = 8) => {
    if (!trackId) { toast.error("Audio is unavailable for this recording."); return; }
    void playPreview(trackId, `${scope}:${id}`, t, len);
  };
  const isOn = (id: string) => state.key === `${scope}:${id}`;
  return { jump, stop: stopPreview, isOn, playing: state.key?.startsWith(scope + ":") ? state.at : null };
}

function JumpButton({ id, t, player, label, len }: { id: string; t: number; player: ReturnType<typeof useJumpPlayer>; label?: string; len?: number }) {
  const on = player.isOn(id);
  return <Button type="button" size="sm" variant="outline" aria-pressed={on} aria-label={on ? "Stop preview" : `Play preview from ${formatTime(t)}`} onClick={() => on ? player.stop() : player.jump(id, t, len)} className={`h-8 shrink-0 gap-1.5 rounded-sm font-mono text-xs ${on ? "border-accent-cyan bg-accent-cyan/10 text-accent-cyan" : "border-surface-border text-text-lcd"}`}>
    {on ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3" />}{on ? "Stop" : label ?? formatTime(t)}
  </Button>;
}

function NowPlaying({ player }: { player: ReturnType<typeof useJumpPlayer> }) {
  if (player.playing == null) return null;
  return <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-sm border border-accent-cyan/50 bg-accent-cyan/5 px-3 py-2">
    <span className="font-mono text-xs uppercase text-accent-cyan">Preview playing from {formatTime(player.playing)}</span>
    <Button type="button" size="sm" onClick={player.stop} className="h-8 gap-1.5 rounded-sm bg-accent-cyan font-mono text-xs text-surface-base hover:bg-accent-cyan/80"><Square className="h-3 w-3 fill-current" />Stop preview</Button>
  </div>;
}

function ToolFrame({ title, tag, children }: { title: string; tag: string; children: React.ReactNode }) {
  return <section className="studio-panel mb-6 p-4 sm:p-6">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-surface-border pb-4">
      <p className="font-mono text-xs uppercase tracking-[0.06em] text-accent-cyan">{title}</p>
      <StatusPill>{tag}</StatusPill>
    </div>
    {children}
  </section>;
}

/** Segmented LED meter: discrete cells read like hardware, not a web progress bar. */
function LedMeter({ value, amber }: { value: number; amber?: boolean }) {
  const cells = 20, lit = Math.round(Math.max(0, Math.min(100, value)) / 100 * cells);
  return <div className="flex h-2 gap-[2px]" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
    {Array.from({ length: cells }, (_, i) => <span key={i} className={`flex-1 rounded-[1px] ${i < lit ? (amber ? "bg-accent-amber" : "bg-accent-cyan") : "bg-surface-border"}`} />)}
  </div>;
}

function hookOf(p: PrimaryHook | null, result: FullAnalysis) {
  if (p) return p.arc ?? { start: p.start, end: p.end };
  const s = result.hook?.startSec ?? 0, e = result.hook?.endSec || s + 15;
  return { start: s, end: e };
}
const totalOf = (secs: Sec[], hook: { end: number }) => Math.max(secs.at(-1)?.endSec ?? 0, hook.end + 10, 60);
const lsKey = (k: string, id: string | null) => `unmute:${k}:${id ?? "local"}`;
function usePersisted<T>(key: string, init: T) {
  const [v, setV] = useState<T>(init);
  useEffect(() => { try { const s = localStorage.getItem(key); if (s) setV(JSON.parse(s)); } catch { /* ignore */ } }, [key]);
  const set = (n: T) => { setV(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* ignore */ } };
  return [v, set] as const;
}

/* ---------------- Phase 3: Persona simulator ---------------- */
const PERSONAS = [
  { id: "scroller", name: "Late-Night Scroller", window: 8, desc: "Decides in seconds. Needs an instant hook or a strong first sound." },
  { id: "curator", name: "Playlist Curator", window: 30, desc: "Listens past 30 s (the stream-count line) and judges whether the track earns its slot." },
  { id: "dj", name: "Club / DJ Head", window: 60, desc: "Tolerates long intros, but needs a clear build and a payoff worth mixing into." },
] as const;

export function PersonaSimulator({ result, trackId }: { result: FullAnalysis; trackId: string | null }) {
  const p = usePrimaryHook(trackId);
  const secs = useSections(trackId);
  const player = useJumpPlayer(trackId, "persona");
  const [sel, setSel] = useState(0);
  const hook = hookOf(p, result);
  const total = totalOf(secs, hook);
  const persona = PERSONAS[sel];
  const intro = secs[0]?.label.toLowerCase().includes("intro") ? secs[0].endSec : 0;
  // Payoff: hook within persona's patience window = good; risk point = end of window if hook not yet arrived.
  const payoff = Math.max(0, Math.min(100, Math.round(100 - Math.max(0, hook.start - persona.window) / Math.max(persona.window, 1) * 50 - (persona.id === "scroller" ? intro * 3 : 0))));
  const risk = hook.start <= persona.window ? null : persona.id === "scroller" ? Math.min(persona.window, intro || persona.window) : persona.window;
  const riskSec = risk != null ? secs.find(s => risk >= s.startSec && risk < s.endSec) : undefined;
  return <ToolFrame title="Persona simulator / skip-risk" tag="RULE-BASED ESTIMATE">
    <NowPlaying player={player} />
    <div className="mb-6 grid gap-2 sm:grid-cols-3">{PERSONAS.map((x, i) => <Button key={x.id} type="button" variant="ghost" aria-pressed={sel === i} onClick={() => { setSel(i); player.stop(); }} className={`h-auto flex-col items-start whitespace-normal rounded-sm border p-4 text-left hover:bg-surface-border ${sel === i ? "border-accent-cyan bg-accent-cyan/5 text-text-lcd" : "border-surface-border text-text-muted-steel"}`}><span className="text-sm">{x.name}</span><span className="font-mono text-xs uppercase">Patience ≈ {x.window}s</span></Button>)}</div>
    <div className="relative mb-2 h-10 overflow-hidden rounded-sm border border-surface-border bg-surface-base">
      {secs.map((s, i) => <div key={i} className="absolute top-0 h-full border-l border-surface-border" style={{ left: `${s.startSec / total * 100}%`, width: `${(s.endSec - s.startSec) / total * 100}%` }}><span className="ml-1 block truncate font-mono text-xs uppercase text-text-muted-steel">{s.label}</span></div>)}
      <div className="absolute top-0 h-full bg-accent-cyan/10" style={{ width: `${Math.min(persona.window, total) / total * 100}%` }} />
      <div className="absolute top-0 h-full bg-accent-amber/30" style={{ left: `${hook.start / total * 100}%`, width: `${Math.max(0.5, (hook.end - hook.start) / total * 100)}%` }} />
      {risk != null && <div className="absolute top-0 h-full w-0.5 bg-destructive" style={{ left: `${risk / total * 100}%` }} />}
    </div>
    <p className="mb-5 font-mono text-xs uppercase text-text-muted-steel">Cyan = patience window · Amber = your hook · Red line = likely skip point</p>
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <p className="font-mono text-xs uppercase text-text-muted-steel">Hook payoff gauge</p>
        <p className="studio-lcd mt-2 inline-block font-mono text-3xl tabular-nums text-text-lcd">{payoff}<span className="text-sm text-text-muted-steel"> / 100</span></p>
        <div className="mt-3"><LedMeter value={payoff} amber={payoff < 60} /></div>
      </div>
      <div className="text-sm leading-relaxed text-text-lcd">
        <p className="text-text-muted-steel">{persona.desc}</p>
        <p className="mt-2">{risk == null ? `Your hook lands at ${formatTime(hook.start)}, inside this listener's window. Low skip risk.` : `Skip risk around ${formatTime(risk)}${riskSec ? ` (${riskSec.label})` : ""} — the hook only arrives at ${formatTime(hook.start)}. Tease it earlier.`}</p>
        <div className="mt-4 flex flex-wrap gap-2">{risk != null && <JumpButton id="risk" t={risk} player={player} label={`Hear ${formatTime(risk)}`} />}<JumpButton id="hook" t={hook.start} player={player} label={`Hear hook ${formatTime(hook.start)}`} /></div>
      </div>
    </div>
  </ToolFrame>;
}

/* ---------------- Phase 4: Platform clip markers ---------------- */
const PLATFORMS = [
  { id: "tiktok", name: "TikTok / Reels", len: 15, note: "Start on the punch — first frame must hit." },
  { id: "spotify", name: "Spotify / DSPs", len: 30, note: "Canvas/preview window; listeners must reach 30 s for a stream to count." },
  { id: "shorts", name: "YouTube Shorts", len: 20, note: "Slightly longer loop; a clean loop point boosts replays." },
] as const;

export function PlatformClipTool({ result, trackId }: { result: FullAnalysis; trackId: string | null }) {
  const p = usePrimaryHook(trackId);
  const secs = useSections(trackId);
  const player = useJumpPlayer(trackId, "platform");
  const [sel, setSel] = useState(0);
  const hook = hookOf(p, result);
  const total = totalOf(secs, hook);
  const plat = PLATFORMS[sel];
  const isDrop = p?.archetype === "drop";
  const start = Math.max(0, plat.len === 15 ? (isDrop ? hook.end - 15 : hook.start) : hook.start - (plat.len - (hook.end - hook.start)) / 2 * (plat.id === "spotify" ? 1 : 0.5));
  const clip = { start, end: Math.min(total, start + plat.len) };
  const fitFromAI = result.platforms.fits.find(f => f.platform.toLowerCase().includes(plat.id === "spotify" ? "spotify" : plat.id === "tiktok" ? "tiktok" : "youtube"));
  const containment = Math.round(Math.max(0, Math.min(hook.end, clip.end) - Math.max(hook.start, clip.start)) / Math.max(1, Math.min(plat.len, hook.end - hook.start)) * 100);
  const save = Math.round(fitFromAI && fitFromAI.score >= 2 ? fitFromAI.score * 0.6 + containment * 0.4 : containment);
  const text = `${plat.name} clip: ${formatTime(clip.start)} – ${formatTime(clip.end)} (${plat.len}s)`;
  return <ToolFrame title="Platform clip markers" tag="HOOK-BASED SUGGESTION">
    <NowPlaying player={player} />
    <div className="mb-6 grid gap-2 sm:grid-cols-3">{PLATFORMS.map((x, i) => <Button key={x.id} type="button" variant="ghost" aria-pressed={sel === i} onClick={() => { setSel(i); player.stop(); }} className={`h-auto flex-col items-start whitespace-normal rounded-sm border p-4 text-left hover:bg-surface-border ${sel === i ? "border-accent-cyan bg-accent-cyan/5 text-text-lcd" : "border-surface-border text-text-muted-steel"}`}><span className="text-sm">{x.name}</span><span className="font-mono text-xs uppercase">{x.len}s clip</span></Button>)}</div>
    <div className="relative mb-6 h-8 overflow-hidden rounded-sm border border-surface-border bg-surface-base">
      <div className="absolute top-0 h-full bg-accent-amber/25" style={{ left: `${hook.start / total * 100}%`, width: `${(hook.end - hook.start) / total * 100}%` }} />
      <div className="absolute top-0 h-full border-2 border-accent-cyan" style={{ left: `${clip.start / total * 100}%`, width: `${(clip.end - clip.start) / total * 100}%` }} />
    </div>
    <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
      <div>
        <p className="studio-lcd inline-block font-mono text-2xl tabular-nums text-text-lcd">{formatTime(clip.start)} – {formatTime(clip.end)}</p>
        <p className="mt-2 text-sm text-text-muted-steel">{plat.note}{isDrop && plat.len === 15 ? " Ends on the drop to leave viewers wanting more." : ""}</p>
        <p className="mt-4 font-mono text-xs uppercase text-text-muted-steel">Save potential (hook coverage{fitFromAI ? " + AI fit" : ""})</p>
        <div className="mt-2 flex items-center gap-3"><div className="flex-1"><LedMeter value={save} /></div><span className="font-mono text-sm tabular-nums text-text-lcd">{save}/100</span></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <JumpButton id={plat.id} t={clip.start} player={player} len={plat.len} label="Preview clip" />
        <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5 border-surface-border text-text-lcd" onClick={() => { navigator.clipboard.writeText(text); toast.success("Clip timestamps copied"); }}><Copy className="h-3 w-3" />Copy timestamps</Button>
      </div>
    </div>
  </ToolFrame>;
}

/* ---------------- Phase 5: DAW quests + Sonic Prescription ---------------- */
const parseTime = (s: string) => { const m = s.match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };

type Kind = "harsh" | "low" | "mix" | "pacing";
type Rx = { type: BiquadFilterType; freq: number; q: number; gain: number; name: string };
const RX: Record<Exclude<Kind, "pacing">, Rx> = {
  harsh: { type: "peaking", freq: 3500, q: 2.0, gain: -3.5, name: "vocal_harshness" },
  low: { type: "lowshelf", freq: 120, q: 0.7, gain: -2.5, name: "low_end_mud" },
  mix: { type: "peaking", freq: 450, q: 1.8, gain: -3.0, name: "mid_boxiness" },
};
const classify = (s: string): Kind => {
  const t = s.toLowerCase();
  if (/harsh|sibil|bright|cymbal|hi-?hat|high[- ]end|treble|brittle|glare|sizzl|pierc|fizz|screech|ear[- ]fatig/.test(t)) return "harsh";
  if (/low[- ]end|bass|sub|mud|kick|boom/.test(t)) return "low";
  if (/pac|tempo|bpm|build|arrang|intro|structure|transition|riser|energy/.test(t)) return "pacing";
  return "mix";
};
const KIND_LABEL: Record<Kind, string> = { mix: "Chorus / hook", pacing: "Pre-chorus build", harsh: "Peak high-end window", low: "Peak low-end section" };

/** Route each quest type to a distinct musical section, inferred from the tagged arrangement. */
function targetFor(kind: Kind, secs: Sec[], hook: { start: number; end: number }) {
  const has = (s: Sec, re: RegExp) => re.test(s.label.toLowerCase());
  const hookIdx = secs.findIndex(s => hook.start >= s.startSec && hook.start < s.endSec);
  if (kind === "mix") return hook.start;
  if (kind === "pacing") {
    const pre = secs.find(s => has(s, /pre|build|riser/) && s.endSec <= hook.start + 1);
    if (pre) return pre.startSec;
    if (hookIdx > 0) return Math.max(secs[hookIdx - 1].startSec, hook.start - 10);
    return Math.max(0, hook.start - 10);
  }
  if (kind === "harsh") {
    const ch = secs.filter(s => has(s, /chorus|hook|drop|climax|solo/));
    const late = ch.filter(s => s.startSec > hook.end).at(-1);
    return late ? late.startSec + Math.min(8, (late.endSec - late.startSec) / 2) : hook.start + Math.max(0, (hook.end - hook.start) / 2);
  }
  const lo = secs.find(s => has(s, /drop|verse|bass/) && Math.abs(s.startSec - hook.start) > 5);
  return lo ? lo.startSec : Math.max(0, hook.start - 20);
}

/** Dedicated prescription player: one audio element → BiquadFilter → output, filter gain ramps for click-free A/B. */
const rx = { audio: null as HTMLAudioElement | null, trackId: null as string | null, url: "", ctx: null as AudioContext | null, filter: null as BiquadFilterNode | null, buf: null as AudioBuffer | null, bufId: null as string | null };
async function ensureRx(trackId: string) {
  if (rx.audio && rx.trackId === trackId) return;
  const { url } = await resolveTrackAudioUrl(trackId);
  if (!url) throw new Error("no url");
  rx.audio?.pause();
  const a = new Audio(); a.crossOrigin = "anonymous"; a.preload = "auto"; a.src = url;
  rx.ctx ??= new AudioContext();
  const f = rx.ctx.createBiquadFilter();
  rx.ctx.createMediaElementSource(a).connect(f); f.connect(rx.ctx.destination);
  Object.assign(rx, { audio: a, trackId, url, filter: f });
}
function applyRx(r: Rx | null, on: boolean, instant = false) {
  const f = rx.filter, c = rx.ctx; if (!f || !c) return;
  if (r) { f.type = r.type; f.frequency.value = r.freq; f.Q.value = r.q; }
  const g = r && on ? r.gain : 0;
  if (instant) f.gain.value = g; else f.gain.setTargetAtTime(g, c.currentTime, 0.03);
}

function encodeWav(b: AudioBuffer) {
  const ch = b.numberOfChannels, len = b.length, rate = b.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); out.setUint32(4, 36 + len * ch * 2, true); w(8, "WAVE"); w(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, rate, true);
  out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, "data"); out.setUint32(40, len * ch * 2, true);
  const data = Array.from({ length: ch }, (_, i) => b.getChannelData(i));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, data[c][i])); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return new Blob([out], { type: "audio/wav" });
}

function limiterText(title: string) {
  return [`UNMUTE Prescription — ${title}`, "Type: Master limiter / gain staging", "Output ceiling: -1.0 dBTP (true peak, 4x oversampling)", "Mix bus trim: -0.7 dB before the limiter", "Plugins: FabFilter Pro-L 2 / iZotope Ozone Maximizer / Ableton Limiter", "Note: re-measure true peak after the change."].join("\n");
}
function recipeText(title: string, r: Rx) {
  return [`UNMUTE Sonic Prescription — ${title}`, `Filter: ${r.type === "lowshelf" ? "Low shelf" : "Peaking bell"}`, `Frequency: ${r.freq} Hz`, `Q: ${r.q.toFixed(1)}`, `Gain: ${r.gain.toFixed(1)} dB`, "Plugins: FabFilter Pro-Q 3 / Ableton EQ Eight / Logic Channel EQ", "Note: a starting point to audition in your DAW, not a measured fault fix."].join("\n");
}

export function ProductionQuests({ result, trackId }: { result: FullAnalysis; trackId: string | null }) {
  const p = usePrimaryHook(trackId);
  const secs = useSections(trackId);
  const hook = hookOf(p, result);
  const quests = useMemo(() => {
    type Q = { title: string; detail: string; priority: string; kind: Kind; t: number; rx: Rx | null; limiter?: boolean; flag?: string };
    const q: Q[] = [];
    const flags = new Set((result.mixChecks ?? []).filter(c => c.status === "fix").map(c => c.flag));
    const seen = new Set<string>();
    // 1) One card per verified flag, with the prescription type matched to the issue.
    for (const c of result.mixChecks ?? []) {
      if (c.status !== "fix" || seen.has(c.flag)) continue;
      seen.add(c.flag);
      const spectral = c.flag === "low_mid_mud" || c.flag === "lead_masking_at_hook";
      const rx: Rx | null = spectral ? { type: "peaking", freq: c.center_hz ?? (c.flag === "low_mid_mud" ? 354 : 2050), q: c.flag === "low_mid_mud" ? 1.4 : 2.0, gain: c.flag === "low_mid_mud" ? -2.5 : -3.0, name: c.flag } : null;
      const t = c.flag === "lead_masking_at_hook" ? hook.start : c.flag === "low_mid_mud" ? targetFor("low", secs, hook) : hook.start;
      q.push({ title: `${c.label} · ${c.cited_value}`, detail: c.artist_summary, priority: "high", kind: c.flag === "clipping_risk" ? "mix" : spectral ? "mix" : "pacing", t, rx, limiter: c.flag === "clipping_risk", flag: c.flag });
    }
    // 2) AI suggestions, skipping anything that repeats a flag card.
    const covers = (text: string) => {
      const t = text.toLowerCase();
      if (flags.has("clipping_risk") && /clip|true peak|dbtp|limit|ceiling|peak/.test(t)) return true;
      if (flags.has("low_mid_mud") && /mud|low[- ]mid|boxy/.test(t)) return true;
      if (flags.has("lead_masking_at_hook") && /mask|buried|lead/.test(t)) return true;
      if (flags.has("over_compressed") && /compress|crest|squash/.test(t)) return true;
      if (flags.has("sub_phase_issue") && /phase|mono|correlation/.test(t)) return true;
      return false;
    };
    const add = (title: string, detail: string, priority: string, ts?: string) => {
      const text = `${title} ${detail}`;
      const key = text.toLowerCase().replace(/[^a-z0-9.-]+/g, " ").trim().slice(0, 60);
      if (covers(text) || seen.has(key)) return;
      seen.add(key);
      const kind = classify(text);
      const limiter = /clip|true peak|dbtp|limiter|ceiling/i.test(text);
      // Bell EQ only belongs to measured masking flags; plain suggestions stay listening checks.
      q.push({ title, detail, priority, kind, t: (ts ? parseTime(ts) : null) ?? parseTime(detail) ?? targetFor(kind, secs, hook), rx: null, limiter });
    };
    if (result.telemetry) add(result.telemetry.critical_flag.headline, result.telemetry.critical_flag.tactical_action, "high", result.telemetry.critical_flag.timestamp);
    result.improvements.forEach(imp => add(imp.area as string, imp.suggestion, imp.priority));
    return q;
  }, [result, secs, hook.start, hook.end]);
  const [done, setDone] = usePersisted<number[]>(lsKey("quests", trackId), []);
  const [mode, setMode] = useState<Record<number, boolean>>({}); // true = B (prescribed)
  const [playing, setPlaying] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const timer = useRef(0);
  const count = done.filter(i => i < quests.length).length;
  const pct = quests.length ? Math.round(count / quests.length * 100) : 0;

  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = 0; try { rx.audio?.pause(); } catch { /* ignore */ } setPlaying(null); };
  useEffect(() => {
    const vis = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); stop(); void rx.ctx?.suspend(); };
  }, []);

  const play = async (i: number) => {
    if (!trackId) { toast.error("Audio is unavailable for this recording."); return; }
    stopPreview(); stop();
    const q = quests[i];
    try {
      await ensureRx(trackId);
      await rx.ctx!.resume();
      applyRx(q.rx, !!mode[i], true);
      rx.audio!.currentTime = Math.max(0, q.t);
      await rx.audio!.play();
      setPlaying(i);
      timer.current = window.setTimeout(stop, 15000);
    } catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) toast.error("Could not play this moment."); }
  };
  const toggle = (i: number, b: boolean) => {
    setMode(m => ({ ...m, [i]: b }));
    const q = quests[i];
    if (playing === i && q.rx) applyRx(q.rx, b);
  };
  const download = async (i: number) => {
    const q = quests[i]; if (!trackId || !q.rx) return;
    setBusy(i);
    try {
      if (rx.bufId !== trackId) {
        const { url } = await resolveTrackAudioUrl(trackId);
        if (!url) throw new Error("no url");
        const ab = await (await fetch(url)).arrayBuffer();
        const tmp = new AudioContext(); rx.buf = await tmp.decodeAudioData(ab); void tmp.close(); rx.bufId = trackId;
      }
      const src = rx.buf!, start = Math.min(Math.max(0, q.t), Math.max(0, src.duration - 1)), dur = Math.min(15, src.duration - start);
      const off = new OfflineAudioContext(src.numberOfChannels, Math.ceil(dur * src.sampleRate), src.sampleRate);
      const node = off.createBufferSource(); node.buffer = src;
      const r = q.rx!, f = off.createBiquadFilter();
      f.type = r.type; f.frequency.value = r.freq; f.Q.value = r.q; f.gain.value = mode[i] ? r.gain : 0;
      node.connect(f); f.connect(off.destination); node.start(0, start, dur);
      const blob = encodeWav(await off.startRendering());
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `unmute_${mode[i] ? "fix" : "raw"}_${r.name}.wav`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch { toast.error("Could not render the snippet."); } finally { setBusy(null); }
  };

  return <ToolFrame title="DAW production quests / sonic prescription" tag={`${count}/${quests.length} ${pct === 100 ? "READY FOR MASTER" : "COMPLETE"}`}>
    {playing != null && <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-sm border border-accent-cyan/50 bg-accent-cyan/5 px-3 py-2">
      <span className="font-mono text-xs uppercase text-accent-cyan">Playing {formatTime(quests[playing].t)} · {mode[playing] && quests[playing].kind !== "pacing" ? "B: Prescribed fix" : "A: Raw mix"}</span>
      <Button type="button" size="sm" onClick={stop} className="h-8 gap-1.5 rounded-sm bg-accent-cyan font-mono text-xs text-surface-base hover:bg-accent-cyan/80"><Square className="h-3 w-3 fill-current" />Stop preview</Button>
    </div>}
    <div className="mb-4"><LedMeter value={pct} /></div>
    <ul className="space-y-2">{quests.map((q, i) => { const d = done.includes(i); const r = q.rx; const on = playing === i; const b = !!mode[i];
      return <li key={i} className={`rounded-sm border p-4 ${d ? "border-accent-cyan/40" : "border-surface-border"}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <button type="button" aria-pressed={d} aria-label={d ? "Mark not done" : "Mark done"} onClick={() => setDone(d ? done.filter(n => n !== i) : [...done, i])} className="mt-0.5 shrink-0">{d ? <Check className="h-5 w-5 text-accent-cyan" /> : <Circle className="h-5 w-5 text-text-muted-steel" />}</button>
          <div className="min-w-0 flex-1"><p className={`text-sm text-text-lcd ${d ? "line-through opacity-70" : ""}`}>{q.title} {q.priority === "high" && <StatusPill tone="amber">HIGH</StatusPill>}</p><p className="mt-1 text-xs leading-relaxed text-text-muted-steel">{q.detail}</p>
            <p className="mt-2 font-mono text-xs uppercase text-accent-amber">Target · {q.flag === "lead_masking_at_hook" || q.limiter ? "Primary hook" : KIND_LABEL[q.kind]} · {formatTime(q.t)}</p></div>
          <Button type="button" size="sm" variant="outline" aria-pressed={on} onClick={() => on ? stop() : void play(i)} className={`h-8 shrink-0 gap-1.5 rounded-sm font-mono text-xs ${on ? "border-accent-cyan bg-accent-cyan/10 text-accent-cyan" : "border-surface-border text-text-lcd"}`}>{on ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3" />}{on ? "Stop" : formatTime(q.t)}</Button>
        </div>
        {r ? <div className="mt-4 grid gap-3 border-t border-surface-border pt-4 md:grid-cols-2">
          <div>
            <div role="group" aria-label="A/B audition" className="inline-flex rounded-sm border border-surface-border">
              <button type="button" aria-pressed={!b} onClick={() => toggle(i, false)} className={`px-3 py-1.5 font-mono text-xs uppercase ${!b ? "bg-surface-border text-text-lcd" : "text-text-muted-steel"}`}>A: Raw mix</button>
              <button type="button" aria-pressed={b} onClick={() => toggle(i, true)} className={`px-3 py-1.5 font-mono text-xs uppercase ${b ? "bg-accent-cyan/15 text-accent-cyan" : "text-text-muted-steel"}`}>B: Prescribed fix</button>
            </div>
            <Button type="button" size="sm" variant="outline" disabled={busy === i} onClick={() => void download(i)} className="mt-3 flex h-8 gap-1.5 border-surface-border font-mono text-xs text-text-lcd"><Download className="h-3 w-3" />{busy === i ? "Rendering…" : `Download reference snippet (.wav) · ${b ? "B" : "A"}`}</Button>
          </div>
          <div className="studio-lcd rounded-sm p-3 font-mono text-xs text-text-lcd">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
              <span className="text-text-muted-steel">TYPE</span><span>{r.type === "lowshelf" ? "LOW SHELF" : "PEAK BELL"}</span>
              <span className="text-text-muted-steel">FREQ</span><span>{r.freq.toLocaleString()} Hz</span>
              <span className="text-text-muted-steel">Q</span><span>{r.q.toFixed(1)}</span>
              <span className="text-text-muted-steel">GAIN</span><span className="text-accent-amber">{r.gain.toFixed(1)} dB</span>
            </div>
            <p className="mt-2 text-xs uppercase text-text-muted-steel">Pro-Q 3 · EQ Eight · Logic Channel EQ</p>
            <Button type="button" size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(recipeText(q.title, r)); toast.success("Recipe copied"); }} className="mt-2 h-7 gap-1.5 border-surface-border text-xs text-text-lcd"><Copy className="h-3 w-3" />Copy recipe</Button>
          </div>
        </div> : q.limiter ? <div className="studio-lcd mt-4 rounded-sm p-3 font-mono text-xs text-text-lcd">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums sm:grid-cols-4">
              <span className="text-text-muted-steel">TYPE</span><span>MASTER LIMITER</span>
              <span className="text-text-muted-steel">CEILING</span><span className="text-accent-amber">-1.0 dBTP</span>
              <span className="text-text-muted-steel">MIX BUS TRIM</span><span className="text-accent-amber">-0.7 dB</span>
              <span className="text-text-muted-steel">OVERSAMPLING</span><span>4× (true peak)</span>
            </div>
            <p className="mt-2 uppercase text-text-muted-steel">Pro-L 2 · Ozone Maximizer · Ableton Limiter</p>
            <Button type="button" size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(limiterText(q.title)); toast.success("Recipe copied"); }} className="mt-2 h-7 gap-1.5 border-surface-border text-xs text-text-lcd"><Copy className="h-3 w-3" />Copy recipe</Button>
          </div> : <p className="mt-3 border-t border-surface-border pt-3 font-mono text-xs uppercase text-text-muted-steel">{q.kind === "pacing" ? "Arrangement move — no EQ prescription. Audition the build into the hook." : "Listening check — no measured masking, so no EQ prescription."}</p>}
      </li>; })}</ul>
    {!quests.length && <p className="text-sm text-text-muted-steel">No production quests in this report.</p>}
    <p className="mt-4 text-xs text-text-muted-steel">Previews play 15 s. EQ prescriptions are starting-point suggestions applied live in your browser, not measured fault fixes. Target sections are inferred from your tagged arrangement.</p>
  </ToolFrame>;
}

/* ---------------- Phase 6: Release runway ---------------- */
/** onLockedExport returns true when it blocked the download (e.g. demo visitor not signed in). */
export function ReleaseRunway({ result, trackId, trackTitle, audio = null, onLockedExport }: { result: FullAnalysis; trackId: string | null; trackTitle: string; audio?: AudioMetrics | null; onLockedExport?: () => Promise<boolean> }) {
  const p = usePrimaryHook(trackId);
  const secs = useSections(trackId);
  const hook = hookOf(p, result);
  const [date, setDate] = usePersisted<string>(lsKey("release-date", trackId), "");
  const [min, setMin] = useState("");
  const [report, setReport] = useState<null | { title: string; detail: string; priority: string; done: boolean }[]>(null);
  const openReport = () => {
    const t = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "--");
    const qs = [
      ...(result.telemetry?.critical_flag ? [{ title: t(result.telemetry.critical_flag.headline), detail: t(result.telemetry.critical_flag.tactical_action), priority: "high" }] : []),
      ...(result.improvements ?? []).map(i => ({ title: t(i.area), detail: t(i.suggestion), priority: t(i.priority) })),
    ];
    let done: number[] = [];
    try { const s = localStorage.getItem(lsKey("quests", trackId)); if (s) done = JSON.parse(s); } catch { /* ignore */ }
    setReport(qs.map((q, i) => ({ ...q, done: done.includes(i) })));
  };
  useEffect(() => { setMin(new Date().toISOString().slice(0, 10)); }, []);
  const cut = `${formatTime(hook.start)}–${formatTime(Math.min(hook.end, hook.start + 15))}`;
  const steps = [
    { d: -28, t: "Submit to Spotify for Artists (editorial pitch)", n: `Pitch the hook moment at ${formatTime(hook.start)}.` },
    { d: -21, t: "Pre-save link + cover art reveal", n: "Start collecting pre-saves." },
    { d: -14, t: `Tease the 15s cut (${cut})`, n: "Post on TikTok / Reels / Shorts; caption around the hook." },
    { d: -7, t: "Second teaser + behind-the-scenes", n: "Show how the hook was made." },
    { d: 0, t: "Release day — full track + visualizer", n: "Push the pre-save audience to stream." },
    { d: 7, t: "Follow-up content with the hook", n: result.consistency?.retentionTip || "Keep posting the hook moment." },
  ];
  const base = date ? new Date(date + "T00:00:00") : null;
  const mark = (d: number) => d === 0 ? "RELEASE" : `${d > 0 ? "+" : ""}${d / 7}W`;
  const fmt = (d: number) => base ? `${mark(d)} · ${new Date(base.getTime() + d * 864e5).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}` : mark(d);
  const daysAway = base && min ? Math.round((base.getTime() - new Date(min + "T00:00:00").getTime()) / 864e5) : null;
  const brief = async () => {
    if (onLockedExport && (await onLockedExport())) return;
    try {
      const num = (v: number | null | undefined, unit: string, dp = 1) => typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(dp)} ${unit}` : "-- (not measured)";
      const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "--");
      const quests: { title: string; detail: string; priority: string }[] = [
        ...(result.telemetry?.critical_flag ? [{ title: txt(result.telemetry.critical_flag.headline), detail: txt(result.telemetry.critical_flag.tactical_action), priority: "high" }] : []),
        ...(result.improvements ?? []).map(i => ({ title: txt(i.area), detail: txt(i.suggestion), priority: txt(i.priority) })),
      ];
      let done: number[] = [];
      try { const s = localStorage.getItem(lsKey("quests", trackId)); if (s) done = JSON.parse(s); } catch { /* ignore */ }
      const dur = Math.max(0, hook.end - hook.start);
      const lines = [
        `UNMUTE PRODUCTION BRIEF — ${txt(trackTitle)}`, `Generated ${new Date().toLocaleString()}`, "",
        "MEASURED AUDIO (browser DSP)",
        `  Tempo:            ${num(audio?.bpm, "BPM", 0)}`,
        `  Key:              ${audio?.musicalKey ? audio.musicalKey : "-- (not measured)"}`,
        `  Integrated LUFS:  ${num(audio?.integratedLufs, "LUFS")}`,
        `  True peak:        ${num(audio?.truePeakDbtp, "dBTP")}`, "",
        "PRIMARY HOOK",
        `  Archetype:  ${p?.archetype ?? "-- (not committed; using detected hook)"}`,
        `  Window:     ${formatTime(hook.start)}–${formatTime(hook.end)} (${dur.toFixed(1)} s)`,
        `  15s cut:    ${cut}`, "",
        "ARRANGEMENT",
        ...(secs.length ? secs.map(s => `  ${formatTime(s.startSec)}–${formatTime(s.endSec)}  ${txt(s.label)}`) : ["  -- (no sections tagged)"]), "",
        `DAW ACTIONS (${done.filter(i => i < quests.length).length}/${quests.length} done)`,
        ...(quests.length ? quests.map((q, i) => `  [${done.includes(i) ? "x" : " "}] [${q.priority}] ${q.title}: ${q.detail}`) : ["  -- (none)"]), "",
        `RELEASE RUNWAY${date ? ` (release ${date})` : " (no date set)"}`, ...steps.map(s => `  ${fmt(s.d)}  ${s.t}`), "",
        "Note: measured values come from the browser; hook and arrangement are producer-confirmed; scores and advice are AI/rule-based guidance, not listener data.",
      ];
      const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${(trackTitle || "").replace(/[^\w-]+/g, "_") || "track"}_brief.txt`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch { toast.error("Could not create the brief."); }
  };
  return <ToolFrame title="Release runway planner" tag="PLAN / NOT FORECAST">
    <HandoverReport open={report !== null} onClose={() => setReport(null)} onPrint={async () => (onLockedExport ? onLockedExport() : false)}
      result={result} audio={audio} trackTitle={trackTitle} hook={hook} archetype={p?.archetype ?? null} sections={secs} actions={report ?? []} releaseDate={date} />
    <div className="mb-5 flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 font-mono text-xs uppercase text-text-muted-steel">Target release date
        <input type="date" min={min} value={date} onChange={e => setDate(e.target.value)} className="h-9 rounded-sm border border-surface-border bg-surface-base px-2 text-sm text-text-lcd [color-scheme:dark]" />
      </label>
      <Button type="button" size="sm" variant="outline" onClick={() => void brief()} className="h-9 gap-1.5 border-surface-border text-text-lcd"><Download className="h-3.5 w-3.5" />Download text brief</Button>
      <Button type="button" size="sm" onClick={openReport} className="h-9 gap-1.5">Open studio handover report</Button>
    </div>
    {daysAway != null && daysAway < 21 && <p role="alert" className="mb-4 rounded-sm border border-accent-amber/50 bg-accent-amber/10 p-3 text-sm text-text-lcd">Only {daysAway} day{daysAway === 1 ? "" : "s"} away. Spotify for Artists editorial pitches need at least 7 days, and about 3 weeks is recommended — consider moving the date to {new Date(new Date(min + "T00:00:00").getTime() + 21 * 864e5).toLocaleDateString(undefined, { month: "short", day: "numeric" })} or later.</p>}
    <ol className="relative space-y-3 border-l border-surface-border pl-5">{steps.map((s, i) => <li key={i} className="relative">
      <span className={`absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ${s.d === 0 ? "bg-accent-amber" : "bg-accent-cyan"}`} />
      <p className="font-mono text-xs uppercase tabular-nums text-accent-cyan">{fmt(s.d)}</p>
      <p className="text-sm text-text-lcd">{s.t}</p>
      <p className="text-xs text-text-muted-steel">{s.n}</p>
    </li>)}</ol>
  </ToolFrame>;
}
