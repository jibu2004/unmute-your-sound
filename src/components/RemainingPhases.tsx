import { useEffect, useMemo, useRef, useState } from "react";
import { producerStore, hydrateProducerEdits, onProducerEdits } from "@/lib/producer-store";
import { Check, Circle, Headphones, Play, Target } from "lucide-react";
import type { FullAnalysis } from "@/lib/analysis-types";
import { resolveTrackAudioUrl } from "@/lib/track-audio";
import { TrackScrubber, formatTime } from "@/components/TrackScrubber";
import { Button } from "@/components/ui/button";
import { DiagnosticCard } from "@/components/ui/diagnostic-card";
import { FindingReveal } from "@/components/ui/finding-reveal";
import { StatusPill } from "@/components/ui/status-pill";

import { PersonaSimulator, PlatformClipTool, ProductionQuests, ReleaseRunway } from "@/components/BlockTwoTools";
// Older reports can contain ambiguous 0–1 scores; never present 1 as 1/100 or inflate it to 100.
const score = (value: number) => Number.isFinite(value) && value >= 2 && value <= 100 ? value : null;
const scoreText = (value: number) => score(value) == null ? "Unscored" : `${Math.round(value)} / 100`;
const clamp = (value: number) => score(value) ?? 0;

function PhaseFrame({ number, name, children }: { number: string; name: string; children: React.ReactNode }) {
  return <div className="space-y-7 bg-surface-base text-text-lcd">
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-surface-border pb-5">
      <div><p className="font-mono text-xs uppercase text-accent-cyan">{number} / {name}</p><h2 className="mt-2 text-[28px] font-bold leading-tight">{name}</h2></div>
      <StatusPill tone="cyan">AI INTERPRETATION</StatusPill>
    </header>
    {children}
  </div>;
}

function Readout({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return <div className="border-b border-surface-border py-3 last:border-0"><p className="font-mono text-xs uppercase text-text-muted-steel">{label}</p><p className="mt-1 break-words font-mono text-lg text-text-lcd">{value} {unit && <span className="text-xs text-text-muted-steel">{unit}</span>}</p></div>;
}

function SignalBar({ value, amber = false }: { value: number; amber?: boolean }) {
  return <div role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score(value) == null ? undefined : Math.round(clamp(value))} aria-valuetext={scoreText(value)} className="h-1.5 w-full bg-surface-border"><div className={`h-full ${amber ? "bg-accent-amber" : "bg-accent-cyan"}`} style={{ width: `${clamp(value)}%` }} /></div>;
}

type Win = { start: number; end: number };
export type Archetype = "drop" | "climax" | "chorus" | "breakdown";
export const ARCHETYPES: { id: Archetype; icon: string; label: string; hint: string; aLabel: string; bLabel: string }[] = [
  { id: "drop", icon: "⚡", label: "The Drop / Riser Hook", hint: "Pre-drop riser & release — Techno, House, EDM", aLabel: "Build + Drop", bLabel: "15s Pre-Drop Riser" },
  { id: "climax", icon: "🎸", label: "The Instrumental Climax", hint: "Peak melodic lead / solo moment", aLabel: "Full Solo Arc", bLabel: "15s Solo Peak" },
  { id: "chorus", icon: "🎤", label: "Vocal / Melodic Chorus", hint: "Harmonic recurrence & lyrical catchiness", aLabel: "Full Chorus Phrase", bLabel: "15s Hook Line" },
  { id: "breakdown", icon: "⭕", label: "Breakdown / Strip-Back", hint: "Band drops out, solo vocal / texture remains", aLabel: "Full Breakdown Arc", bLabel: "15s Drop-In Cut" },
];
const archOf = (id?: Archetype) => ARCHETYPES.find(a => a.id === id) ?? ARCHETYPES[2];
const primaryKey = (id: string | null) => `unmute:primary-hook:${id ?? "local"}`;
export type PrimaryHook = Win & { source: "A" | "B"; archetype?: Archetype; mode?: "single" | "ab"; arc?: Win };
export function readPrimaryHook(trackId: string | null): PrimaryHook | null {
  if (typeof window === "undefined") return null;
  try { const v = producerStore.getItem(primaryKey(trackId)); return v ? JSON.parse(v) : null; } catch { return null; }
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
const archKey = (id: string | null) => `unmute:hook-archetype:${id ?? "local"}`;
const arcKey = (id: string | null, a: Archetype) => `unmute:hook-arc:${id ?? "local"}:${a}`;

/** 10 Hz envelopes: rms = loudness, bright = share of upper-mid/treble content (first-difference energy / signal energy). */
type Env = { env: Float32Array; bright: Float32Array; rate: number; mean: number; brightMean: number };
const meanOf = (arr: Float32Array, rate: number, a: number, b: number) => { const i = Math.max(0, Math.floor(a * rate)), j = Math.min(arr.length, Math.ceil(b * rate)); if (j <= i) return 0; let s = 0; for (let k = i; k < j; k++) s += arr[k]; return s / (j - i); };
const envMean = (r: Env, a: number, b: number) => meanOf(r.env, r.rate, a, b);
const db = (a: number, b: number) => 20 * Math.log10((a || 1e-9) / (b || 1e-9));
/** Strongest energy rise (phrase-boundary onset) in [t-back, t+fwd]. */
function snapToOnset(r: Env, t: number, back: number, fwd: number) {
  const rise = (x: number) => (envMean(r, x, x + 1) - envMean(r, x - 1.5, x)) / (r.mean || 1);
  let best = t, bestV = rise(t) * 1.15;
  for (let x = Math.max(1.5, t - back); x <= t + fwd; x += 0.1) { const v = rise(x); if (v > bestV) { bestV = v; best = x; } }
  return Math.round(best * 10) / 10;
}
const r1 = (x: number) => Math.round(x * 10) / 10;

type Detection = { a: Win; b: Win; found: boolean; note: string };
type Sec = { label: string; startSec: number; endSec: number };
const secKey = (id: string | null) => `unmute:sections:${id ?? "local"}`;
export function readSections(id: string | null): Sec[] {
  try { const v = JSON.parse(producerStore.getItem(secKey(id)) ?? "[]"); return Array.isArray(v) ? v.filter((s: Sec) => typeof s?.label === "string" && s.endSec > s.startSec) : []; } catch { return []; }
}
/** Candidate B = punchy 15 s window inside A, never identical to A. */
function bInside(a: Win, total: number, prefer: "start" | "end" | number = "start"): Win {
  const len = a.end - a.start;
  const bl = Math.min(15, len > 6 ? Math.max(4, len - 3) : Math.max(4, len * 0.6));
  let s = prefer === "start" ? a.start : prefer === "end" ? a.end - bl : prefer;
  s = Math.max(a.start, Math.min(s, a.end - bl));
  const b = { start: r1(s), end: r1(Math.min(total, s + bl)) };
  if (Math.abs(b.start - a.start) < 0.2 && Math.abs(b.end - a.end) < 0.2) b.end = r1(Math.max(b.start + 3, b.end - 3));
  return b;
}
const has = (s: Sec, re: RegExp) => re.test(s.label.toLowerCase());
/** Step 1: use the arrangement tagged in Phase 1. */
function fromSections(kind: Archetype, secs: Sec[], r: Env | null, total: number): Detection | null {
  if (!secs.length) return null;
  const loud = (s: Sec) => (r ? envMean(r, s.startSec, s.endSec) : 0);
  const arc = (s: Sec): Win => ({ start: r1(s.startSec), end: r1(Math.min(s.endSec, s.startSec + 32, total)) });
  if (kind === "drop") {
    const drop = secs.find(s => has(s, /drop/));
    if (drop) { const a: Win = { start: r1(Math.max(0, drop.startSec - 12)), end: r1(Math.min(total, drop.startSec + 16)) }; return { a, b: bInside(a, total, drop.startSec - 10), found: true, note: `tagged Drop at ${formatTime(drop.startSec)}` }; }
    const i = secs.findIndex((s, k) => k > 0 && has(s, /chorus|hook/) && has(secs[k - 1], /pre|build/));
    if (i > 0) { const x = secs[i].startSec; const a: Win = { start: r1(Math.max(secs[i - 1].startSec, x - 16)), end: r1(Math.min(total, x + 12)) }; return { a, b: bInside(a, total, x - 10), found: true, note: `Build → Chorus at ${formatTime(x)}` }; }
    return null;
  }
  if (kind === "climax") {
    const pick = secs.filter(s => has(s, /solo/))[0] ?? secs.filter(s => has(s, /bridge/)).sort((x, y) => loud(y) - loud(x))[0];
    if (!pick) return null;
    const a = arc(pick); return { a, b: bInside(a, total, "start"), found: true, note: `tagged ${pick.label} at ${formatTime(pick.startSec)}` };
  }
  if (kind === "chorus") {
    const ch = secs.filter(s => has(s, /chorus|hook/) && !has(s, /pre/));
    if (!ch.length) return null;
    const pick = r ? [...ch].sort((x, y) => loud(y) - loud(x))[0] : ch[0];
    const a = arc(pick); return { a, b: bInside(a, total, "start"), found: true, note: `tagged ${pick.label} at ${formatTime(pick.startSec)}` };
  }
  const bd = secs.find(s => has(s, /breakdown|strip/));
  if (bd) { const a = arc(bd); return { a, b: bInside(a, total, "start"), found: true, note: `tagged ${bd.label} at ${formatTime(bd.startSec)}` }; }
  if (!r) return null;
  const lastBig = secs.map((s, k) => ({ s, k })).filter(({ s }) => has(s, /chorus|hook|outro|drop/)).pop();
  const pool = secs.slice(1, lastBig ? lastBig.k : secs.length).filter(s => s.startSec > total * 0.3);
  if (!pool.length) return null;
  const q = pool.sort((x, y) => loud(x) - loud(y))[0];
  if (loud(q) > r.mean * 0.9) return null;
  const a = arc(q); return { a, b: bInside(a, total, "start"), found: true, note: `quietest section (${q.label}) before the finale` };
}
/** Step 2: lightweight relative-contrast heuristics over the envelopes. No neural models, no fixed dB gates. */
function detect(kind: Archetype, r: Env | null, total: number, chorus: Win, secs: Sec[] = []): Detection {
  const fit = (s: number, len: number): Win => { const st = Math.max(0, Math.min(s, total - Math.min(len, total))); return { start: r1(st), end: r1(Math.min(total, st + len)) }; };
  const chorusDet = (): Detection => ({ a: chorus, b: bInside(chorus, total, "start"), found: true, note: "harmonic recurrence window" });
  const tagged = fromSections(kind, secs, r, total);
  if (tagged) return tagged;
  if (!r || kind === "chorus") return kind === "chorus" || !r ? { ...chorusDet(), found: kind === "chorus", note: r ? "harmonic recurrence window" : "waiting for audio" } : chorusDet();
  const away = (x: number) => x < chorus.start - 8 || x > chorus.end + 8;
  // Last resort: a window at a fixed, archetype-specific position away from the chorus — never the chorus itself.
  const distinct = (k: Archetype, note: string): Detection => {
    const pos = k === "drop" ? 0.25 : k === "breakdown" ? 0.65 : 0.55;
    let s = total * pos; if (!away(s)) s = chorus.end + 10 < total - 30 ? chorus.end + 10 : Math.max(0, chorus.start - 40);
    const a = fit(s, 28); return { a, b: bInside(a, total, "start"), found: false, note };
  };
  if (kind === "drop") {
    let best = -1, bestV = 0;
    for (let x = 14; x + 10 <= total; x += 0.25) {
      const pre = envMean(r, x - 2, x), post = envMean(r, x, x + 4);
      const jump = db(post, pre), ramp = db(pre, envMean(r, x - 14, x - 10));
      if (post < r.mean * 0.85 || jump <= 0.5) continue;
      const v = jump + 0.5 * Math.max(0, ramp) + (away(x) ? 0.3 : 0);
      if (v > bestV) { bestV = v; best = x; }
    }
    if (best < 0) {
      // Relaxed pass: largest positive jump anywhere outside the chorus.
      let bx = -1, bv = -Infinity;
      for (let x = 14; x + 10 <= total; x += 0.5) { const v = db(envMean(r, x, x + 4), envMean(r, x - 2, x)) + (away(x) ? 1 : 0); if (v > bv) { bv = v; bx = x; } }
      if (bx < 0) return distinct("drop", "no build-and-release contour found");
      const a: Win = { start: r1(Math.max(0, bx - 16)), end: r1(Math.min(total, bx + 12)) };
      return { a, b: bInside(a, total, bx - 12), found: false, note: `weak lift at ${formatTime(bx)}` };
    }
    const x = snapToOnset(r, best, 1, 1);
    const a: Win = { start: r1(Math.max(0, x - 16)), end: r1(Math.min(total, x + 12)) };
    return { a, b: bInside(a, total, x - 12), found: true, note: `strongest relative lift at ${formatTime(x)} (+${bestV.toFixed(1)})` };
  }
  if (kind === "breakdown") {
    let best = -1, bestDrop = 0;
    for (let x = 12; x + 12 <= total - 6; x += 0.5) {
      const before = envMean(r, x - 10, x), after = envMean(r, x, x + 12);
      if (before < r.mean * 0.8 || after < r.mean * 0.2) continue;
      const d = db(before, after) + (x > total * 0.4 ? 0.5 : 0);
      if (d > bestDrop) { bestDrop = d; best = x; }
    }
    if (best < 0 || bestDrop < 1) {
      // Relaxed pass: quietest 20 s stretch after 30% of the track, before the final 10%.
      let qs = -1, qv = Infinity;
      for (let s = total * 0.3; s + 20 <= total * 0.92; s += 0.5) { const v = envMean(r, s, s + 20); if (v < qv) { qv = v; qs = s; } }
      if (qs < 0) return distinct("breakdown", "no relative energy cut found");
      const a = fit(snapToOnset(r, qs, 2, 1), 30);
      return { a, b: bInside(a, total, "start"), found: false, note: `quietest stretch at ${formatTime(a.start)}` };
    }
    const x = snapToOnset(r, best, 2, 1);
    const a = fit(x, 30);
    return { a, b: bInside(a, total, "start"), found: true, note: `sharpest relative cut at ${formatTime(x)}` };
  }
  // climax: 20 s window with highest loudness x brightness relative to the track, preferring windows outside the chorus.
  const score = (s: number, len: number) => (envMean(r, s, s + len) / (r.mean || 1)) * (meanOf(r.bright, r.rate, s, s + len) / (r.brightMean || 1));
  let best = -1, bestV = 0;
  for (let s = 10; s + 20 <= total - 5; s += 0.5) { const v = score(s, 20) * (away(s) ? 1.05 : 1); if (v > bestV) { bestV = v; best = s; } }
  if (best < 0) return distinct("climax", "no upper-mid peak found");
  const st = snapToOnset(r, best, 4, 2);
  const a = fit(st, 28);
  let bs = a.start, bv = -1;
  for (let s = a.start; s + 15 <= a.end; s += 0.5) { const v = score(s, 15); if (v > bv) { bv = v; bs = s; } }
  return { a, b: bInside(a, total, bs), found: true, note: `brightest sustained peak at ${formatTime(st)}` };
}
/** Pick the archetype whose signature is strongest when the producer hasn't chosen one. */
function autoArchetype(r: Env, total: number, chorus: Win, secs: Sec[]): Archetype {
  if (secs.some(s => has(s, /drop/))) return "drop";
  if (secs.some(s => has(s, /solo/))) return "climax";
  if (secs.some(s => has(s, /breakdown|strip/))) return "breakdown";
  const d = detect("drop", r, total, chorus), b = detect("breakdown", r, total, chorus), c = detect("climax", r, total, chorus);
  if (d.found) { const x = d.a.start + 16; if (db(envMean(r, x, x + 4), envMean(r, x - 2, x)) > 8) return "drop"; }
  if (b.found && b.a.start > total * 0.4) return "breakdown";
  if (c.found && meanOf(r.bright, r.rate, c.a.start, c.a.end) > r.brightMean * 1.25) return "climax";
  return "chorus";
}

type ArchMem = { a?: Win; b?: Win };

export function HookPhase({ result, trackId, trackTitle, durationSeconds, measured = false, bpm = null }: { result: FullAnalysis; trackId: string | null; trackTitle: string; durationSeconds: number | null; measured?: boolean; bpm?: number | null }) {
  const { hook } = result;
  const telemetry = result.telemetry;
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(trackId));
  const [expanded, setExpanded] = useState(false);
  const total = durationSeconds || Math.max(hook.endSec + 20, 120);
  const [rms, setRms] = useState<Env | null>(null);
  const [secs, setSecs] = useState<Sec[]>([]);
  const [rev, setRev] = useState(0);
  useEffect(() => { hydrateProducerEdits(trackId); return onProducerEdits(trackId, () => setRev(r => r + 1)); }, [trackId]);
  useEffect(() => {
    setSecs(readSections(trackId));
    const on = (e: Event) => { if ((e as CustomEvent).detail?.trackId === trackId) setSecs(readSections(trackId)); };
    window.addEventListener("unmute:sections", on);
    return () => window.removeEventListener("unmute:sections", on);
  }, [trackId, rev]);
  const chorus: Win = useMemo(() => {
    const len = Math.max(3, hook.endSec - hook.startSec);
    if (!rms) return { start: hook.startSec, end: hook.endSec };
    const st = snapToOnset(rms, hook.startSec, 35, 2);
    return { start: st, end: Math.min(total, st + len) };
  }, [rms, hook.startSec, hook.endSec, total]);

  const [archetype, setArchetype] = useState<Archetype | null>(null);
  const [picked, setPicked] = useState(false);
  const [mem, setMem] = useState<Partial<Record<Archetype, ArchMem>>>({});
  const bTouched = useRef(false);
  const [active, setActive] = useState<"A" | "B">("A");
  const [primary, setPrimary] = useState<PrimaryHook | null>(null);

  useEffect(() => {
    try { const a = producerStore.getItem(archKey(trackId)) as Archetype | null; if (a && ARCHETYPES.some(x => x.id === a)) { setArchetype(a); setPicked(true); } } catch { /* ignore */ }
    const loaded: Partial<Record<Archetype, ArchMem>> = {};
    for (const { id } of ARCHETYPES) {
      try { const v = JSON.parse(producerStore.getItem(arcKey(trackId, id)) ?? "null"); if (v && typeof v.start === "number") loaded[id] = { a: v }; else if (v && (v.a || v.b)) loaded[id] = v; } catch { /* ignore */ }
    }
    const p = readPrimaryHook(trackId);
    if (p) { setPrimary(p); if (p.archetype) { setArchetype(p.archetype); if (p.source === "B") loaded[p.archetype] = { ...loaded[p.archetype], b: { start: p.start, end: p.end } }; } }
    setMem(loaded);
  }, [trackId, rev]);
  useEffect(() => { if (archetype === null && rms) setArchetype(autoArchetype(rms, total, chorus, secs)); }, [archetype, rms, total, chorus, secs]);
  const kind: Archetype = archetype ?? "chorus";
  const meta = archOf(kind);
  const det = useMemo(() => detect(kind, rms, total, chorus, secs), [kind, rms, total, chorus, secs]);
  const arcOverride = mem[kind]?.a ?? null;
  // Default Candidate A = the single detected hook window shared by every phase; B = a later energy lift.
  const detectedWin: Win = { start: r1(hook.startSec), end: r1(Math.min(total, hook.endSec || hook.startSec + 15)) };
  const useDetected = !arcOverride && !picked;
  const candA: Win = arcOverride ?? (useDetected ? detectedWin : det.a);
  const lateLift: Win = Math.abs(det.a.start - detectedWin.start) > 5 ? det.a : bInside(det.a, total, "end");
  const candB: Win = mem[kind]?.b ?? (arcOverride ? bInside(candA, total, "start") : useDetected ? lateLift : det.b);
  const saveMem = (k: Archetype, m: ArchMem) => { setMem(prev => ({ ...prev, [k]: m })); try { if (m.a || m.b) producerStore.setItem(arcKey(trackId, k), JSON.stringify(m)); else producerStore.removeItem(arcKey(trackId, k)); } catch { /* ignore */ } };
  const setCandB = (fn: (b: Win) => Win) => saveMem(kind, { ...mem[kind], b: fn(candB) });

  const chooseArchetype = (a: Archetype) => { setArchetype(a); setPicked(true); setActive("A"); setSecs(readSections(trackId)); try { producerStore.setItem(archKey(trackId), a); } catch { /* ignore */ } };
  const persistArc = (w: Win | null) => saveMem(kind, w ? { a: w, b: mem[kind]?.b } : {});

  useEffect(() => {
    if (!trackId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    resolveTrackAudioUrl(trackId).then(s => { if (!cancelled) setAudioUrl(s.url); }).catch(() => {}).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [trackId]);
  // Decode once; build 10 Hz loudness and brightness envelopes.
  useEffect(() => {
    if (!audioUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const buf = await (await fetch(audioUrl)).arrayBuffer();
        const ctx = new OfflineAudioContext(1, 1, 44100);
        const audio = await ctx.decodeAudioData(buf);
        const ch = audio.getChannelData(0); const hop = Math.floor(audio.sampleRate / 10);
        const n = Math.floor(ch.length / hop);
        const env = new Float32Array(n), bright = new Float32Array(n); let sum = 0, bsum = 0;
        for (let i = 0; i < n; i++) {
          let s = 0, d = 0;
          for (let j = i * hop; j < (i + 1) * hop; j++) { s += ch[j] * ch[j]; const df = ch[j] - (j > 0 ? ch[j - 1] : 0); d += df * df; }
          env[i] = Math.sqrt(s / hop); bright[i] = s > 1e-9 ? Math.sqrt(d / s) : 0; sum += env[i]; bsum += bright[i];
        }
        if (!cancelled) setRms({ env, bright, rate: 10, mean: sum / Math.max(1, n), brightMean: bsum / Math.max(1, n) });
      } catch { /* readouts stay blank */ }
    })();
    return () => { cancelled = true; };
  }, [audioUrl]);

  const win = active === "A" ? candA : candB;
  const { start, end } = win;
  const length = Math.max(0, end - start);
  const pacing = start <= 15 ? "Instant — lands inside the first 15 s" : start <= 30 ? "Fast — inside the 30 s skip window" : start <= 60 ? "Moderate — after the 30 s skip window" : "Late — listeners may skip before it arrives";
  const fit15 = length <= 15 ? "Fits a 15 s clip" : `Needs trimming by ${Math.round(length - 15)} s`;
  const fit30 = length <= 30 ? (length >= 7 ? "Fits a 30 s clip" : "Too short to carry 30 s") : `Needs trimming by ${Math.round(length - 30)} s`;
  const energy = rms && rms.mean > 0 ? db(envMean(rms, start, end), rms.mean) : null;
  const energyText = energy == null || !isFinite(energy) ? "--" : `${energy >= 0 ? "+" : ""}${energy.toFixed(1)} dB`;
  const brightText = rms && rms.brightMean > 0 ? `${Math.round((meanOf(rms.bright, rms.rate, start, end) / rms.brightMean - 1) * 100)}% vs track` : "--";
  const isPrimary = primary != null && primary.archetype === kind && Math.abs(primary.start - start) < 0.3 && Math.abs(primary.end - end) < 0.3;
  const lift = rms ? db(envMean(rms, start, Math.min(end, start + 4)), envMean(rms, Math.max(0, start - 6), start)) : null;
  const liftText = lift == null || !isFinite(lift) ? "--" : `${lift >= 0 ? "+" : ""}${lift.toFixed(1)} dB`;
  const beat = bpm ? 60 / bpm : null;
  const tempoAlign = beat ? (() => { const off = (start % (beat * 4)) / beat; const d = Math.min(off, 4 - off); return d < 0.25 ? "On the bar downbeat" : `${d.toFixed(1)} beats off the bar`; })() : "-- (tempo not measured)";
  const lengthBars = beat ? `${(length / (beat * 4)).toFixed(1)} bars` : null;
  const setBStart = (v: number) => { bTouched.current = true; setActive("B"); setCandB(b => ({ start: Math.min(v, b.end - 3), end: b.end })); };
  const setBEnd = (v: number) => { bTouched.current = true; setActive("B"); setCandB(b => ({ start: b.start, end: Math.max(v, b.start + 3) })); };
  const commit = () => {
    const p: PrimaryHook = { start, end, source: active, archetype: kind, arc: candA };
    setPrimary(p);
    try { producerStore.setItem(primaryKey(trackId), JSON.stringify(p)); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("unmute:primary-hook", { detail: { trackId, ...p } }));
  };
  const toggle = (k: "A" | "B", label: string) => <button type="button" aria-pressed={active === k} onClick={() => setActive(k)}
    className={`flex-1 border px-3 py-3 text-left font-mono text-xs uppercase transition-colors ${active === k ? "border-accent-cyan bg-accent-cyan/10 text-accent-cyan" : "border-surface-border bg-surface-panel text-text-muted-steel hover:text-text-lcd"}`}>
    <span className="flex items-center gap-2"><Headphones className="h-3.5 w-3.5" />Audition {k} · {label}</span>
    <span className="mt-1 block text-xs text-text-muted-steel">{formatTime(k === "A" ? candA.start : candB.start)}–{formatTime(k === "A" ? candA.end : candB.end)}{primary?.source === k && primary.archetype === kind ? " · primary" : ""}</span></button>;
  const slider = (label: string, value: number, min: number, max: number, onChange: (v: number) => void) => <label className="mt-3 block font-mono text-xs uppercase text-text-muted-steel">{label} · {formatTime(value)}
    <input type="range" min={min} max={max} step={0.5} value={value} onChange={e => onChange(Number(e.target.value))} className="studio-range mt-2 w-full accent-[var(--studio-amber)]" aria-label={label} /></label>;
  const readoutNote = active === "A"
    ? `Full musical arc: arrives at ${formatTime(start)} (${Math.round(start / Math.max(1, total) * 100)}% through the track) and runs ${Math.round(length)} s — the complete ${kind === "drop" ? "build and release" : "phrase"} for streaming listeners.`
    : length <= 15 ? `Viral cut: ${Math.round(length)} s fits a 15 s TikTok / Reels clip${kind === "drop" ? " and ends right on the drop — maximum anticipation" : ""}.` : `Viral cut: ${Math.round(length)} s is over the 15 s clip limit — trim ${Math.round(length - 15)} s.`;

  return <PhaseFrame number="02" name="Hook Analysis">
    <DiagnosticCard label="UNMUTE / HOOK A/B AUDITION" status={`AUDITIONING ${active}`} primaryLabel="Track transport" secondaryLabel="Candidate readout"
      primary={<>
        <div className="mb-4">
          <p className="mb-2 font-mono text-xs uppercase text-text-muted-steel">Hook archetype{archetype === null ? " · detecting…" : ""}</p>
          <div role="radiogroup" aria-label="Hook archetype" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {ARCHETYPES.map(a => <button key={a.id} type="button" role="radio" aria-checked={kind === a.id} onClick={() => chooseArchetype(a.id)}
              className={`border px-3 py-2 text-left transition-colors ${kind === a.id ? "border-accent-amber bg-accent-amber/10 text-accent-amber" : "border-surface-border bg-surface-panel text-text-muted-steel hover:text-text-lcd"}`}>
              <span className="block font-mono text-xs uppercase">{a.icon} {a.label}</span><span className="mt-1 block text-xs text-text-muted-steel">{a.hint}</span></button>)}
          </div>
        </div>
        <div className="mb-4 border border-surface-border bg-surface-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-mono text-xs uppercase text-accent-amber"><Target className="h-3.5 w-3.5" /> Candidate A · {meta.aLabel} · {arcOverride ? "set by you" : useDetected ? `detected hook ${formatTime(detectedWin.start)}–${formatTime(detectedWin.end)}` : det.found ? det.note : `${det.note} — set it by ear`}</p>
            {arcOverride && <Button size="sm" variant="ghost" onClick={() => persistArc(null)}>Reset to detected</Button>}
          </div>
          {slider("Candidate A start", candA.start, 0, Math.max(1, total - 3), v => { setActive("A"); persistArc({ start: v, end: Math.min(total, v + (candA.end - candA.start)) }); })}
          {slider("Candidate A end", candA.end, 3, total, v => { setActive("A"); persistArc({ start: candA.start, end: Math.max(v, candA.start + 3) }); })}
        </div>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">{toggle("A", meta.aLabel)}{toggle("B", meta.bLabel)}</div>
        <TrackScrubber retargetKey={`${active}-${kind}`} audioUrl={audioUrl} loading={loading} hookStart={start} hookEnd={end} fallbackDuration={total} seedLabel={trackTitle + hook.hookLine} emptyMessage="Audio is unavailable for this recording." />
        <div className="mt-6 border border-surface-border bg-surface-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="flex items-center gap-2 font-mono text-xs uppercase text-accent-amber"><Target className="h-3.5 w-3.5" /> Candidate B · {meta.bLabel}</p><Button size="sm" variant="ghost" onClick={() => saveMem(kind, { a: mem[kind]?.a })}>Reset B</Button></div>
          {slider("Candidate B start", candB.start, 0, Math.max(1, total - 3), setBStart)}
          {slider("Candidate B end", candB.end, 3, total, setBEnd)}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={commit} disabled={isPrimary}>{isPrimary ? <><Check className="h-4 w-4" /> Primary Hook Active</> : <>Set {active} as Primary Hook</>}</Button>
          {primary && <StatusPill tone="amber">PRIMARY / {archOf(primary.archetype).label} · {primary.source} · {formatTime(primary.start)}–{formatTime(primary.end)}</StatusPill>}
        </div></>}
      secondary={<><StatusPill tone="cyan">AUDITIONING {active}</StatusPill>
        <p className="mt-3 border border-accent-amber/40 p-3 text-xs text-text-lcd">{readoutNote}</p>
        <Readout label="Arrival · measured from window" value={formatTime(start)} /><p className="text-xs text-text-muted-steel">{pacing}</p>
        <Readout label="Length" value={`${Math.round(length)} s${lengthBars ? ` · ${lengthBars}` : ""}`} />
        <Readout label="Tempo alignment · measured" value={tempoAlign} />
        <Readout label="Entry lift vs previous 6 s · measured" value={liftText} />
        <Readout label="Energy vs track average · measured" value={energyText} />
        <Readout label="Upper-mid brightness · measured" value={brightText} />
        <Readout label="TikTok / Reels 15 s" value={fit15} />
        <Readout label="TikTok / Reels 30 s" value={fit30} />
        {active === "A" && kind === "chorus" && !arcOverride ? <><Readout label="Hook potential · AI estimate" value={scoreText(hook.hookScore)} /><SignalBar value={hook.hookScore} amber />
          <Readout label="Replay potential · AI estimate" value={scoreText(hook.replayPotential)} /><SignalBar value={hook.replayPotential} /></>
          : <p className="mt-3 text-xs text-text-muted-steel">AI scores apply only to the original detected chorus window. Re-run analysis to score this window.</p>}
        {telemetry && <div className="mt-5 border-t border-surface-border pt-4"><StatusPill tone="amber">{measured ? "LEVEL SEGMENT" : "ARRANGEMENT"} / {telemetry.critical_flag.timestamp}</StatusPill><p className="mt-3 text-sm text-text-lcd">{telemetry.critical_flag.headline}</p><p className="mt-2 text-sm text-text-muted-steel">{telemetry.critical_flag.tactical_action}</p></div>}</>}
    />
    <FindingReveal category={`${meta.label.toUpperCase()} / CANDIDATE ${active} / ${formatTime(start)}–${formatTime(end)}`} takeaway={active === "A" && kind === "chorus" ? hook.hookLine || pacing : pacing}
      explanation={`How Candidate A was found for "${meta.label}": ${kind === "drop" ? "the biggest loudness jump that follows a steady build over the previous 16 s; A covers the 16 s build plus 12 s of the drop, B is the 15 s just before the drop." : kind === "breakdown" ? "the sharpest point where loudness falls after a loud passage but a lead element keeps playing; A covers 31 s from that point, B its first 15 s." : kind === "climax" ? "the 20 s stretch with the most combined loudness and upper-mid/treble brightness (where solos and lead lines sit); A covers 28 s from there, B the brightest 15 s inside it." : `the section whose harmony repeats most strongly later in the song. ${hook.reason}`} These are simple signal rules computed in your browser, not an AI listening to the song — if they miss, move the A sliders by ear. Hook and replay scores are AI assessments, not listener data.`}
      expanded={expanded} onExpandedChange={setExpanded} />
  </PhaseFrame>;
}

type AnchorKind = "audience" | "platforms" | "improvements" | "consistency";
function HookAnchor({ trackId, kind, result }: { trackId?: string | null; kind: AnchorKind; result: FullAnalysis }) {
  const saved = usePrimaryHook(trackId ?? null);
  const detected = !saved && result.hook?.endSec > result.hook?.startSec;
  const p: PrimaryHook | null = saved ?? (detected ? { start: result.hook.startSec, end: result.hook.endSec, source: "A", archetype: "chorus" } : null);
  const [secs, setSecs] = useState<Sec[]>([]);
  useEffect(() => {
    hydrateProducerEdits(trackId ?? null);
    const load = () => setSecs(readSections(trackId ?? null));
    load();
    const on = (e: Event) => { if ((e as CustomEvent).detail?.trackId === (trackId ?? null)) load(); };
    window.addEventListener("unmute:sections", on);
    const off = onProducerEdits(trackId ?? null, load);
    return () => { window.removeEventListener("unmute:sections", on); off(); };
  }, [trackId]);
  if (!p) return <p className="mb-4 border border-surface-border p-3 font-mono text-xs uppercase text-text-muted-steel">No primary hook confirmed yet · set one in Phase 2 to anchor this advice</p>;
  const arc = p.arc ?? { start: p.start, end: p.end };
  const t = formatTime(arc.start), te = formatTime(arc.end), cut = `${formatTime(arc.start)}–${formatTime(Math.min(arc.end, arc.start + 15))}`;
  const inSec = secs.find(s => arc.start >= s.startSec - 0.5 && arc.start < s.endSec);
  const prevSec = inSec ? secs[secs.indexOf(inSec) - 1] : undefined;
  const kindA: Archetype = p.archetype ?? (p.mode === "single" ? "breakdown" : "chorus");
  const moment = { drop: "the build-up into the drop", climax: "the instrumental climax", chorus: "the chorus hook", breakdown: "the breakdown payoff" }[kindA];
  const text: Record<AnchorKind, string> = {
    audience: kindA === "drop" ? `Retention plan: the riser (${t}–${te}) is the anticipation hook. Keep earlier sections tight so listeners reach the build; the tension before the drop is what holds them.` : `Retention plan: everything before ${t} must keep listeners in the track long enough to reach ${moment} (${t}–${te}).${arc.start > 30 ? " It arrives after the 30 s skip window, so the intro needs a tease of it." : ""}`,
    platforms: `Short-form: post the ${cut} cut on TikTok / Reels / Shorts${kindA === "drop" ? ", ending on the drop to create curiosity" : ""}. Streaming: pitch ${t}–${te} as the peak moment, and consider an edit that reaches ${t} sooner.`,
    improvements: {
      drop: `Mix focus at ${t}: automate a filter sweep and riser volume through the build, thin the low end just before the drop, and make the drop hit with full kick and bass for maximum contrast.`,
      climax: `Mix focus at ${t}: give the lead instrument room in 1–5 kHz, carve competing guitars/synths and vocals, and ride its level so the solo stays on top without harsh peaks.`,
      chorus: `Mix focus at ${t}: keep the lead vocal forward and clear, widen the chorus backing, and lift the arrangement slightly versus the verse so the hook feels bigger.`,
      breakdown: `Mix focus at ${t}: make the instrument drop clean and abrupt, keep the remaining lead dry and forward, and use reverb/delay throws on phrase tails so the drop feels like contrast, not a level dip.`,
    }[kindA],
    consistency: `Release strategy: tease the ${cut} cut before release, lead promo assets with ${moment} at ${t}, and caption around "wait for ${t}" to pull short-form listeners into the full track.`,
  };
  return <div className="mb-4 border border-accent-amber/40 bg-surface-panel p-4">
    <StatusPill tone="amber">{detected ? `ANCHORED TO DETECTED HOOK: ${t}–${te} (EDIT IN PHASE 2)` : `ANCHORED / ${archOf(kindA).label.toUpperCase()} · ${t}–${te}`}</StatusPill>
    {inSec && <p className="mt-2 font-mono text-xs uppercase text-text-muted-steel">Lands in your tagged section: {inSec.label}{prevSec ? ` · after ${prevSec.label}` : ""}</p>}
    <p className="mt-3 text-sm leading-relaxed text-text-lcd">{text[kind]}{inSec && kind === "audience" && prevSec ? ` Make the ${prevSec.label} set up the ${inSec.label} payoff.` : ""}</p>
    <p className="mt-2 text-xs text-text-muted-steel">{detected ? "Guidance follows the hook detected in your audio" : "Guidance follows the hook you confirmed in Phase 2"}; it is advice, not measured listener data.</p>
  </div>;
}

export function AudiencePhase({ result, trackId }: { result: FullAnalysis; trackId?: string | null }) {
  const { audience } = result;
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const cluster = audience.clusters[selected];
  return <PhaseFrame number="03" name="Audience Analysis">
    <HookAnchor trackId={trackId} kind="audience" result={result} />
    <PersonaSimulator result={result} trackId={trackId ?? null} />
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
    <HookAnchor trackId={trackId} kind="platforms" result={result} />
    <PlatformClipTool result={result} trackId={trackId ?? null} />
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
    <HookAnchor trackId={trackId} kind="improvements" result={result} />
    <ProductionQuests result={result} trackId={trackId ?? null} />
    <DiagnosticCard label="UNMUTE / PRODUCTION QUEUE" status="REVIEW" primaryLabel="Production suggestions" secondaryLabel="Selected action"
      primary={<><p className="mb-5 font-mono text-xs uppercase text-text-muted-steel">Suggestions / select to inspect</p><div className="space-y-2">{result.improvements.map((imp, i) => <Button key={`${imp.area}-${i}`} type="button" variant="ghost" aria-pressed={selected === i} onClick={() => { setSelected(i); setExpanded(false); }} className={`h-auto w-full justify-between gap-3 whitespace-normal rounded-sm border p-4 text-left hover:bg-surface-border ${selected === i ? "border-accent-cyan bg-accent-cyan/5" : "border-surface-border"}`}><span className="flex items-center gap-3 text-sm text-text-lcd">{reviewed.includes(i) ? <Check className="h-4 w-4 shrink-0 text-accent-cyan" /> : <Circle className="h-4 w-4 shrink-0 text-text-muted-steel" />}{imp.area}</span><StatusPill tone={imp.priority === "high" ? "amber" : "neutral"}>{imp.priority.toUpperCase()}</StatusPill></Button>)}</div>{!result.improvements.length && <p className="text-sm text-text-muted-steel">No improvements suggested in this report.</p>}</>}
       secondary={<><StatusPill tone={item?.priority === "high" ? "amber" : "neutral"}>{item ? `${item.priority.toUpperCase()} PRIORITY` : "NO SUGGESTION"}</StatusPill><Readout label="Production area" value={item?.area || "--"} /><p className="mt-4 text-sm leading-relaxed text-text-lcd">{item?.suggestion}</p>{result.telemetry && <div className="mt-5 border-t border-surface-border pt-4"><StatusPill tone="amber">PIT WALL / {result.telemetry.critical_flag.timestamp}</StatusPill><p className="mt-3 text-sm text-text-lcd">{result.telemetry.critical_flag.tactical_action}</p><p className="mt-2 text-xs text-text-muted-steel">AI suggestion at an inferred section boundary.</p></div>}{item && <Button type="button" variant="outline" onClick={() => setReviewed((current) => current.includes(selected) ? current.filter((n) => n !== selected) : [...current, selected])} className="mt-7 border-surface-border text-text-lcd">{reviewed.includes(selected) ? <Check className="mr-2 h-4 w-4 text-accent-cyan" /> : <Circle className="mr-2 h-4 w-4" />}{reviewed.includes(selected) ? "Reviewed" : "Mark reviewed"}</Button>}<p className="mt-3 text-xs text-text-muted-steel">Review marks are for this session only.</p></>}
    />
     <FindingReveal category={`PRODUCTION / ${item?.area || "GUIDANCE"}`} takeaway={item?.suggestion || "No suggested action in this report."} explanation={result.source === "signal-only" ? "This is a conditional listening check based on signal levels, not a diagnosed mix fault." : "This is an AI production suggestion based on the analyzed recording. Priority reflects the model's assessment, not a measured technical fault."} expanded={expanded} onExpandedChange={setExpanded} />
  </PhaseFrame>;
}

const strategyKeys = ["releaseCadence", "uploadFrequency", "retentionTip", "growthInsight"] as const;
const strategyLabels = ["Release cadence", "Upload frequency", "Audience retention", "Growth insight"];
const CHANNEL_WHY = [
  "Why: editorial playlists need about 3 weeks of lead time, so the cadence is built backwards from your release date.",
  "Why: short-form algorithms reward several posts of the same hook moment, so frequency matters more than variety.",
  "Why: most skips happen in the first 30 seconds, so retention depends on how quickly the hook arrives.",
  "Why: growth compounds when each post points back to the same hook and the full track.",
];
/** Measured evidence + tactical action for the selected channel (no repeated headline). */
function channelEvidence(i: number, audio: import("@/lib/audio-metrics").AudioMetrics | null, result: FullAnalysis) {
  const sub = audio?.spectrum?.subPct, lufs = audio?.integratedLufs, bpm = audio?.bpm;
  const ev = [sub != null ? `Sub-bass ${sub}%` : null, lufs != null ? `${lufs} LUFS` : null, bpm != null ? `${Math.round(bpm)} BPM` : null].filter(Boolean).join(" · ") || "Measurements unavailable";
  const h = `${formatTime(result.hook.startSec)}–${formatTime(result.hook.endSec)}`;
  const loudForStreaming = lufs != null && lufs > -12;
  const act = [
    `Lock the release date 4 weeks out and pitch the ${h} hook to editorial${loudForStreaming ? "; streaming will turn this loud master down, so pitch on feel, not loudness" : ""}.`,
    `Post the ${h} cut 3× per week${bpm != null && bpm >= 120 ? " — the tempo suits fast-cut dance and workout edits" : " — pair it with slower, story-led visuals"}.`,
    `Get listeners to ${formatTime(result.hook.startSec)} fast${result.hook.startSec > 30 ? ": tease the hook in the intro or make a radio edit" : ": the hook already lands inside the skip window"}.`,
    `${sub != null && sub >= 20 ? "Heavy sub-bass favours headphone, car and club listeners" : "A lighter low end travels well on phone speakers"}; aim posts and playlists at that setting.`,
  ][i];
  return `${ev} — ${act}`;
}
export function ConsistencyPhase({ result, trackId, trackTitle = "Track", audio = null, onLockedExport }: { result: FullAnalysis; trackId?: string | null; trackTitle?: string; audio?: import("@/lib/audio-metrics").AudioMetrics | null; onLockedExport?: () => Promise<boolean> }) {
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const current = result.consistency[strategyKeys[selected]];
  return <PhaseFrame number="06" name="Release Strategy">
    <HookAnchor trackId={trackId} kind="consistency" result={result} />
    <ReleaseRunway result={result} trackId={trackId ?? null} trackTitle={trackTitle} audio={audio} onLockedExport={onLockedExport} />
    <DiagnosticCard label="UNMUTE / RELEASE SEQUENCE" status="PLANNING" primaryLabel="Strategy steps" secondaryLabel="Selected strategy"
      primary={<><p className="mb-5 font-mono text-xs uppercase text-text-muted-steel">Choose a planning channel</p><div className="grid gap-2 sm:grid-cols-2">{strategyKeys.map((key, i) => <Button key={key} type="button" variant="ghost" aria-pressed={selected === i} onClick={() => { setSelected(i); setExpanded(false); }} className={`h-24 w-full justify-start gap-3 rounded-sm border p-4 text-left hover:bg-surface-border ${selected === i ? "border-accent-cyan bg-accent-cyan/5 text-text-lcd" : "border-surface-border text-text-muted-steel"}`}>{i === 0 ? <Play className="h-4 w-4 shrink-0" /> : i === 1 ? <Circle className="h-4 w-4 shrink-0" /> : i === 2 ? <Headphones className="h-4 w-4 shrink-0" /> : <Target className="h-4 w-4 shrink-0" />}<span className="whitespace-normal text-sm">{strategyLabels[i]}</span></Button>)}</div></>}
      secondary={<><StatusPill>AI SUGGESTION / NOT FORECAST</StatusPill><Readout label="Selected channel" value={strategyLabels[selected]} /><p className="mt-5 text-base leading-relaxed text-text-lcd">{current}</p><p className="mt-6 border-t border-surface-border pt-4 text-xs text-text-muted-steel">A release plan to test and adapt, not a predicted outcome.</p></>}
    />
     <FindingReveal category={`STRATEGY / ${strategyLabels[selected].toUpperCase()}`} takeaway={channelEvidence(selected, audio, result)} explanation={`${current} ${CHANNEL_WHY[selected]} This is a plan to test, not a measured campaign result.`} expanded={expanded} onExpandedChange={setExpanded} />
  </PhaseFrame>;
}
