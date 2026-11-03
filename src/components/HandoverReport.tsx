import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Printer, X } from "lucide-react";
import type { FullAnalysis } from "@/lib/analysis-types";
import type { AudioMetrics } from "@/lib/audio-metrics";
import { formatTime } from "@/components/TrackScrubber";
import { Button } from "@/components/ui/button";

type Sec = { label: string; startSec: number; endSec: number };
type Tone = "ok" | "warn" | "risk" | "none";
type Action = { title: string; detail: string; priority: string; done: boolean };

const toneBar: Record<Tone, string> = { ok: "bg-accent-cyan", warn: "bg-accent-amber", risk: "bg-destructive", none: "bg-surface-border" };
const toneText: Record<Tone, string> = { ok: "text-accent-cyan", warn: "text-accent-amber", risk: "text-destructive", none: "text-text-muted-steel" };

/** Plain-English rules for measured values. Thresholds are common streaming-delivery conventions, not platform guarantees. */
export function readLoudness(l: number | null | undefined): { tone: Tone; label: string; tip: string } {
  if (typeof l !== "number") return { tone: "none", label: "Not measured", tip: "Loudness could not be measured from this file." };
  if (l > -9) return { tone: "warn", label: "Club loud", tip: "Very loud master. Streaming apps will turn it down, so ask your engineer for a slightly more dynamic streaming master." };
  if (l < -16) return { tone: "warn", label: "Quiet", tip: "Quieter than most releases. Ask for more limiting on the master so it doesn't sound weak next to other songs." };
  return { tone: "ok", label: "Streaming ready", tip: "Loudness sits in the normal streaming range. No change needed." };
}
export function readPeak(p: number | null | undefined): { tone: Tone; label: string; tip: string } {
  if (typeof p !== "number") return { tone: "none", label: "Not measured", tip: "Peak level could not be measured from this file." };
  if (p > 0) return { tone: "risk", label: "Clipping risk", tip: "Set the master limiter ceiling to -1.0 dB so the song doesn't distort on streaming services." };
  if (p > -1) return { tone: "warn", label: "Tight ceiling", tip: "Peaks are close to the limit. Lowering the limiter ceiling to -1.0 dB is safer for streaming." };
  return { tone: "ok", label: "Safe headroom", tip: "Peaks leave safe headroom. No change needed." };
}
export function readCrest(c: number | null | undefined): { tone: Tone; label: string; tip: string } {
  if (typeof c !== "number") return { tone: "none", label: "Not measured", tip: "Dynamics could not be measured from this file." };
  if (c < 7) return { tone: "warn", label: "Squashed", tip: "Drums may sound flat. Ask for less master compression so hits punch through." };
  if (c > 16) return { tone: "warn", label: "Very dynamic", tip: "Big gap between loud and quiet. Light bus compression could glue the mix together." };
  return { tone: "ok", label: "Healthy punch", tip: "Good balance between punch and loudness." };
}

function Editable({ value, onChange, className = "", multiline = false }: { value: string; onChange: (v: string) => void; className?: string; multiline?: boolean }) {
  const base = `w-full resize-none rounded-sm border border-transparent bg-transparent px-1 py-0.5 hover:border-surface-border focus:border-accent-cyan focus:outline-none print:border-transparent ${className}`;
  return multiline
    ? <textarea rows={2} value={value} onChange={e => onChange(e.target.value)} className={base} />
    : <input value={value} onChange={e => onChange(e.target.value)} className={base} />;
}

function Meter({ name, value, pct, read, onTip, tip }: { name: string; value: string; pct: number; read: { tone: Tone; label: string }; tip: string; onTip: (v: string) => void }) {
  return <div className="break-inside-avoid rounded-sm border border-surface-border bg-surface-card p-4">
    <div className="flex items-baseline justify-between gap-2">
      <p className="font-mono text-[10px] uppercase tracking-wider text-text-muted-steel">{name}</p>
      <span className={`font-mono text-[10px] uppercase ${toneText[read.tone]}`}>{read.label}</span>
    </div>
    <p className="mt-1 font-mono text-2xl text-text-lcd">{value}</p>
    <div className="mt-3 flex h-2 gap-0.5">{Array.from({ length: 20 }, (_, i) => <span key={i} className={`flex-1 rounded-[1px] ${i < Math.round(pct * 20) ? toneBar[read.tone] : "bg-surface-border"}`} />)}</div>
    <p className="mt-3 font-mono text-[10px] uppercase text-text-muted-steel">For the artist</p>
    <Editable multiline value={tip} onChange={onTip} className="text-xs text-text-lcd" />
  </div>;
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function HandoverReport({ open, onClose, onPrint, result, audio, trackTitle, hook, archetype, sections, actions: initialActions, releaseDate }: {
  open: boolean; onClose: () => void; onPrint: () => Promise<boolean>;
  result: FullAnalysis; audio: AudioMetrics | null; trackTitle: string;
  hook: { start: number; end: number }; archetype: string | null; sections: Sec[]; actions: Action[]; releaseDate: string;
}) {
  const lr = readLoudness(audio?.integratedLufs), pr = readPeak(audio?.truePeakDbtp), cr = readCrest(audio?.crestFactorDb);
  const [tips, setTips] = useState({ l: lr.tip, p: pr.tip, c: cr.tip });
  const [actions, setActions] = useState<Action[]>(initialActions);
  const [title, setTitle] = useState(trackTitle);
  const [intentOpen, setIntentOpen] = useState(false);
  const [refs, setRefs] = useState("");
  const [vocal, setVocal] = useState("Balanced");
  const [target, setTarget] = useState("Streaming (-14 LUFS)");
  const [notes, setNotes] = useState("");

  useEffect(() => { if (open) { setActions(initialActions); setTitle(trackTitle); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k); document.body.classList.add("handover-open");
    return () => { window.removeEventListener("keydown", k); document.body.classList.remove("handover-open"); };
  }, [open, onClose]);

  // Rule-based checklist score from measured flags + completed actions; not a prediction of success.
  const readiness = useMemo(() => {
    const tones = [lr.tone, pr.tone, cr.tone].filter(t => t !== "none");
    const signal = tones.length ? tones.reduce((s, t) => s + (t === "ok" ? 1 : t === "warn" ? 0.5 : 0), 0) / tones.length : 0.5;
    const work = actions.length ? actions.filter(a => a.done).length / actions.length : 1;
    return Math.round((signal * 0.6 + work * 0.4) * 100);
  }, [lr.tone, pr.tone, cr.tone, actions]);

  if (!open) return null;
  const sp = audio?.spectrum;
  const bands = sp ? [
    { n: "Sub", r: "20–80 Hz", v: sp.subPct, warn: sp.subPct > 45, tip: "Very heavy sub — check kick and bass aren't fighting." },
    { n: "Low-mid", r: "80–500 Hz", v: sp.bassPct, warn: sp.bassPct > 45, tip: "Lots of low-mid — mix may sound muddy or boxy." },
    { n: "Presence", r: "500 Hz–5 kHz", v: sp.midPct, warn: sp.midPct < 15, tip: "Thin presence — vocals may sit too far back." },
    { n: "Air", r: "5–20 kHz", v: sp.highPct, warn: sp.highPct > 35, tip: "Bright top end — watch for harsh cymbals or S sounds." },
  ] : [];
  const num = (v: number | null | undefined, u: string, dp = 1) => typeof v === "number" ? `${v.toFixed(dp)} ${u}` : "--";
  const dur = audio?.durationSeconds || sections.at(-1)?.endSec || hook.end || 1;
  const setAct = (i: number, patch: Partial<Action>) => setActions(a => a.map((x, j) => j === i ? { ...x, ...patch } : x));
  const print = async () => { if (await onPrint()) return; window.print(); };

  return <div className="handover-root fixed inset-0 z-50 overflow-y-auto bg-surface-base print:static print:overflow-visible">
    <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-surface-border bg-surface-base/95 px-4 py-3 backdrop-blur print:hidden">
      <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted-steel">Studio handover · click any text to edit</p>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => void print()} className="gap-1.5"><Printer className="h-3.5 w-3.5" />Print / Save as PDF</Button>
        <Button size="sm" variant="outline" onClick={onClose} aria-label="Close report" className="border-surface-border"><X className="h-4 w-4" /></Button>
      </div>
    </div>

    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8 print:p-0">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-surface-border pb-6">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent-cyan">UNMUTE · Mix & master handover</p>
          <Editable value={title} onChange={setTitle} className="mt-1 text-3xl font-semibold text-text-lcd" />
          <div className="mt-3 flex flex-wrap gap-2 font-mono text-[11px]">
            {[["BPM", num(audio?.bpm, "", 0)], ["Key", audio?.musicalKey ?? "--"], ["Length", formatTime(dur)], ["Release", releaseDate || "--"]].map(([k, v]) =>
              <span key={k} className="rounded-sm border border-surface-border px-2 py-1 text-text-lcd"><span className="text-text-muted-steel">{k} </span>{v}</span>)}
          </div>
        </div>
        <div className="rounded-sm border border-surface-border bg-surface-card p-4 text-center">
          <p className="font-mono text-[10px] uppercase text-text-muted-steel">Release readiness</p>
          <p className={`font-mono text-4xl ${readiness >= 75 ? "text-accent-cyan" : "text-accent-amber"}`}>{readiness}</p>
          <p className="font-mono text-[9px] uppercase text-text-muted-steel">Checklist score · not a forecast</p>
        </div>
      </header>

      <section>
        <h2 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-text-muted-steel">01 · Measured levels</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Meter name="Integrated loudness" value={num(audio?.integratedLufs, "LUFS")} pct={clamp(((audio?.integratedLufs ?? -30) + 30) / 26)} read={lr} tip={tips.l} onTip={v => setTips(t => ({ ...t, l: v }))} />
          <Meter name="True peak" value={num(audio?.truePeakDbtp, "dBTP")} pct={clamp(((audio?.truePeakDbtp ?? -12) + 12) / 14)} read={pr} tip={tips.p} onTip={v => setTips(t => ({ ...t, p: v }))} />
          <Meter name="Crest factor (punch)" value={num(audio?.crestFactorDb, "dB")} pct={clamp((audio?.crestFactorDb ?? 0) / 20)} read={cr} tip={tips.c} onTip={v => setTips(t => ({ ...t, c: v }))} />
        </div>
      </section>

      <section className="break-inside-avoid">
        <h2 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-text-muted-steel">02 · Frequency balance</h2>
        {bands.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{bands.map(b =>
          <div key={b.n} className="rounded-sm border border-surface-border bg-surface-card p-4">
            <div className="flex justify-between font-mono text-[10px] uppercase"><span className="text-text-lcd">{b.n}</span><span className="text-text-muted-steel">{b.r}</span></div>
            <p className={`mt-1 font-mono text-xl ${b.warn ? "text-accent-amber" : "text-text-lcd"}`}>{b.v.toFixed(0)}%</p>
            <div className="mt-2 h-1.5 rounded-full bg-surface-border"><div className={`h-full rounded-full ${b.warn ? "bg-accent-amber" : "bg-accent-cyan"}`} style={{ width: `${clamp(b.v / 100) * 100}%` }} /></div>
            <p className="mt-2 text-xs text-text-muted-steel">{b.warn ? b.tip : "Within a typical range."}</p>
          </div>)}</div>
          : <p className="text-sm text-text-muted-steel">Frequency balance was not measured for this file.</p>}
      </section>

      <section className="break-inside-avoid">
        <h2 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-text-muted-steel">03 · Song map & hook</h2>
        <div className="relative flex h-10 overflow-hidden rounded-sm border border-surface-border bg-surface-card">
          {sections.length ? sections.map((s, i) => <div key={i} className="flex items-center justify-center border-r border-surface-border px-1 font-mono text-[9px] uppercase text-text-muted-steel last:border-r-0" style={{ width: `${((s.endSec - s.startSec) / dur) * 100}%` }}><span className="truncate">{s.label}</span></div>)
            : <p className="m-auto font-mono text-[10px] text-text-muted-steel">No sections tagged</p>}
          <div className="absolute inset-y-0 border-x-2 border-accent-amber bg-accent-amber/20" style={{ left: `${(hook.start / dur) * 100}%`, width: `${Math.max(0.5, ((hook.end - hook.start) / dur) * 100)}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2 font-mono text-[11px]">
          <span className="rounded-sm border border-accent-amber px-2 py-1 text-accent-amber">Hook {formatTime(hook.start)}–{formatTime(hook.end)}</span>
          <span className="rounded-sm border border-surface-border px-2 py-1 text-text-lcd">{archetype ?? "Detected hook"}</span>
          {sections.map((s, i) => <span key={i} className="rounded-sm border border-surface-border px-2 py-1 text-text-muted-steel">{formatTime(s.startSec)} {s.label}</span>)}
        </div>
        <p className="mt-2 text-xs text-text-muted-steel">Engineer: keep the hook window the most exciting moment in the mix.</p>
      </section>

      <section>
        <h2 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-text-muted-steel">04 · Mix action items</h2>
        {actions.length ? <div className="grid gap-3 md:grid-cols-2">{actions.map((a, i) =>
          <div key={i} className="break-inside-avoid rounded-sm border border-surface-border bg-surface-card p-3">
            <div className="flex items-center gap-2">
              <input type="checkbox" checked={a.done} onChange={e => setAct(i, { done: e.target.checked })} className="accent-[var(--accent-cyan)]" aria-label="Done" />
              <span className={`font-mono text-[9px] uppercase ${a.priority === "high" ? "text-accent-amber" : "text-text-muted-steel"}`}>{a.priority}</span>
              <Editable value={a.title} onChange={v => setAct(i, { title: v })} className="text-sm font-medium text-text-lcd" />
            </div>
            <Editable multiline value={a.detail} onChange={v => setAct(i, { detail: v })} className="mt-1 text-xs text-text-muted-steel" />
          </div>)}</div>
          : <p className="text-sm text-text-muted-steel">No action items.</p>}
      </section>

      <section className={`break-inside-avoid rounded-sm border border-surface-border bg-surface-card ${!intentOpen && !refs && !notes ? "print:hidden" : ""}`}>
        <button type="button" onClick={() => setIntentOpen(o => !o)} className="flex w-full items-center justify-between p-4 text-left print:pointer-events-none">
          <span className="font-mono text-[11px] uppercase tracking-wider text-text-muted-steel">05 · Artist intent & references <span className="normal-case print:hidden">(optional)</span></span>
          <ChevronDown className={`h-4 w-4 text-text-muted-steel transition-transform print:hidden ${intentOpen ? "rotate-180" : ""}`} />
        </button>
        <div className={`${intentOpen ? "block" : "hidden"} space-y-4 border-t border-surface-border p-4 print:block`}>
          <label className="block font-mono text-[10px] uppercase text-text-muted-steel">Reference tracks
            <textarea rows={2} value={refs} onChange={e => setRefs(e.target.value)} placeholder="e.g. The Weeknd – Blinding Lights (drum punch)" className="mt-1 w-full rounded-sm border border-surface-border bg-surface-base p-2 font-sans text-sm normal-case text-text-lcd" />
          </label>
          {([["Vocal sound", vocal, setVocal, ["Upfront & dry", "Balanced", "Spacious & reverb-heavy"]], ["Master target", target, setTarget, ["Streaming (-14 LUFS)", "Club loud (-8 LUFS)", "Both versions"]]] as const).map(([lab, val, set, opts]) =>
            <div key={lab}><p className="font-mono text-[10px] uppercase text-text-muted-steel">{lab}</p>
              <div className="mt-1 flex flex-wrap gap-2">{opts.map(o => <button key={o} type="button" onClick={() => set(o)} className={`rounded-sm border px-2.5 py-1 text-xs ${val === o ? "border-accent-cyan text-accent-cyan" : "border-surface-border text-text-muted-steel print:hidden"}`}>{o}</button>)}</div>
            </div>)}
          <label className="block font-mono text-[10px] uppercase text-text-muted-steel">Notes for the engineer
            <textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="What should this song feel like?" className="mt-1 w-full rounded-sm border border-surface-border bg-surface-base p-2 font-sans text-sm normal-case text-text-lcd" />
          </label>
        </div>
      </section>

      <p className="border-t border-surface-border pt-4 font-mono text-[10px] text-text-muted-steel">Levels and frequency balance are measured from the audio file. Hook and song map are producer-confirmed. Advice and readiness score are guidance, not listener data. {result.telemetry?.critical_flag ? "" : ""}</p>
    </div>
  </div>;
}
