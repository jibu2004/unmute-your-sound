import { useEffect, useMemo, useRef, useState } from "react";
import { Guitar, Play, Square, Download, Copy, Shuffle, X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AudioMetrics } from "@/lib/audio-metrics";
import { resolveTrackAudioUrl } from "@/lib/track-audio";
import { generateArrangement, arrangementAsSolo, partAsSolo, renderTab, soloToMidi, roleOf, STRING_NAMES, type SoloLevel, type SoloNote } from "@/lib/solo-architect";

const LEVELS: { id: SoloLevel; label: string; hint: string }[] = [
  { id: "beginner", label: "Beginner melodic", hint: "Few notes, easy to memorise" },
  { id: "blues", label: "Blues / rock", hint: "Bends, slides, hammer-ons" },
  { id: "shred", label: "Full shred", hint: "16th-note runs" },
];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Popup: whole-song guitar part built from measured key, BPM and arrangement, auditioned over the real track. */
export function SoloArchitect({ audio, trackId, onClose }: { audio: AudioMetrics | null; trackId: string; onClose: () => void }) {
  const [level, setLevel] = useState<SoloLevel>("blues");
  const [seed, setSeed] = useState(1);
  const sections = useMemo(() => {
    const s = audio?.sections?.length ? audio.sections : [{ label: "Full track", startSec: 0, endSec: Math.max(16, audio?.durationSeconds ?? 60) }];
    return s.map((x) => ({ label: x.label, startSec: x.startSec, endSec: x.endSec }));
  }, [audio]);
  const autoSolo = Math.max(0, sections.findIndex((s) => roleOf(s.label) === "solo"));
  const [soloAt, setSoloAt] = useState<number>(-1);
  const soloIdx = soloAt < 0 ? autoSolo : soloAt;
  const arr = useMemo(() => generateArrangement({
    key: audio?.musicalKey ?? null, bpm: audio?.bpm ?? null, soloLevel: level, seed,
    sections: sections.map((s, i) => (i === soloIdx && roleOf(s.label) !== "solo" ? { ...s, label: `${s.label} solo` } : s)),
  }), [audio, sections, soloIdx, level, seed]);
  const [sel, setSel] = useState(0);
  const part = arr.parts[Math.min(sel, arr.parts.length - 1)];
  const tab = useMemo(() => (part ? renderTab(partAsSolo(arr, part)) : []), [arr, part]);

  const [trackVol, setTrackVol] = useState(0.7);
  const [gtrVol, setGtrVol] = useState(0.9);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const buf = useRef<AudioBuffer | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const gains = useRef<{ t: GainNode; g: GainNode } | null>(null);
  const raf = useRef<number | null>(null);

  const stop = () => { if (raf.current) cancelAnimationFrame(raf.current); void ctx.current?.close(); ctx.current = null; gains.current = null; setPlaying(null); };
  useEffect(() => stop, []);
  useEffect(() => { if (gains.current) { gains.current.t.gain.value = trackVol; gains.current.g.gain.value = gtrVol; } }, [trackVol, gtrVol]);

  async function getBuffer(ac: AudioContext) {
    if (buf.current) return buf.current;
    const { url } = await resolveTrackAudioUrl(trackId);
    if (!url) throw new Error("no audio");
    const data = await (await fetch(url)).arrayBuffer();
    buf.current = await ac.decodeAudioData(data);
    return buf.current;
  }

  function scheduleNote(ac: AudioContext, out: AudioNode, n: SoloNote, when: number, dur: number) {
    const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter(); o.type = "sawtooth"; lp.frequency.value = 2600;
    const f = 440 * 2 ** ((n.midi - 69) / 12);
    if (n.tech === "b") { o.frequency.setValueAtTime(f / 2 ** (2 / 12), when); o.frequency.linearRampToValueAtTime(f, when + Math.min(0.15, dur / 2)); } else o.frequency.setValueAtTime(f, when);
    if (n.tech === "~" && dur > 0.4) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5.5; lg.gain.value = f * 0.012; l.connect(lg).connect(o.frequency); l.start(when + 0.2); l.stop(when + dur); }
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.22, when + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(lp).connect(g).connect(out); o.start(when); o.stop(when + dur + 0.02);
  }

  /** Play the real track from `from` to `to` (seconds) with the guitar part on top. */
  async function play(id: string, from: number, to: number, withTrack = true) {
    stop();
    const ac = new AudioContext(); ctx.current = ac;
    const t = ac.createGain(), g = ac.createGain(); t.gain.value = trackVol; g.gain.value = gtrVol; t.connect(ac.destination); g.connect(ac.destination); gains.current = { t, g };
    const t0 = ac.currentTime + 0.15;
    if (withTrack) {
      setLoading(true);
      try { const b = await getBuffer(ac); if (ctx.current !== ac) return; const src = ac.createBufferSource(); src.buffer = b; src.connect(t); src.start(t0 + 0.0, from, Math.max(0.1, to - from)); }
      catch { toast("Couldn't load your track audio", { description: "Playing the guitar part on its own instead." }); }
      finally { setLoading(false); }
    }
    const spb = 60 / arr.bpm; const start = ac.currentTime + 0.05;
    for (const p of arr.parts) for (const n of p.notes) {
      const sec = (p.startBeat + n.start) * spb;
      if (sec < from || sec >= to) continue;
      scheduleNote(ac, g, n, start + (sec - from), Math.max(0.08, n.dur * spb));
    }
    setPlaying(id);
    const tick = () => { if (ctx.current !== ac) return; const pos = from + (ac.currentTime - start); setNow(pos); if (pos >= to) { stop(); return; } raf.current = requestAnimationFrame(tick); };
    tick();
  }
  const preRoll = 2 * 4 * (60 / arr.bpm);
  const playPart = () => part && void play(`part-${sel}`, Math.max(0, part.startSec - preRoll), part.endSec);
  const playSong = () => void play("song", 0, arr.parts[arr.parts.length - 1]?.endSec ?? 60);

  function downloadMidi() {
    const url = URL.createObjectURL(new Blob([soloToMidi(arrangementAsSolo(arr)) as BlobPart], { type: "audio/midi" }));
    const a = document.createElement("a"); a.href = url; a.download = `unmute-guitar-${arr.scaleName.replace(/\s+/g, "-")}.mid`; a.click(); URL.revokeObjectURL(url);
  }
  const copyTab = () => { void navigator.clipboard.writeText(arr.parts.map((p) => `[${p.label} · ${fmt(p.startSec)}] ${p.idea}\n\n${renderTab(partAsSolo(arr, p)).join("\n\n")}`).join("\n\n\n")); toast("Whole-song tab copied"); };
  const current = playing ? arr.parts.findIndex((p) => now >= p.startSec && now < p.endSec) : -1;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-surface-base/80 p-2 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Guitar Arranger" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-surface-border bg-surface-panel shadow-2xl">
        <header className="flex items-center justify-between border-b border-surface-border px-4 py-3">
          <div className="flex items-center gap-2"><Guitar className="h-5 w-5 text-accent-cyan" /><span className="font-mono text-xs uppercase tracking-wider text-text-lcd">Guitar Arranger · whole song</span></div>
          <button type="button" autoFocus onClick={onClose} aria-label="Close Guitar Arranger" className="text-text-muted-steel hover:text-text-lcd"><X className="h-4 w-4" /></button>
        </header>
        <div className="space-y-4 overflow-y-auto p-4">
          <p className="text-xs text-text-muted-steel">A guitar part for every section of your song, in <span className="font-mono text-text-lcd">{arr.scaleName}</span> at <span className="font-mono text-text-lcd">{arr.bpm} BPM</span>{audio?.musicalKey ? "" : " (key not detected — assumed)"}. Section times come from the analysis; press play to hear it over your own track and judge by ear.</p>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={playing === "song" ? stop : playSong} className="inline-flex items-center gap-1.5 rounded-sm bg-accent-cyan px-3 py-2 text-xs font-semibold text-surface-base">
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : playing === "song" ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{playing === "song" ? "Stop" : "Play whole song with guitar"}</button>
            {playing && <span className="font-mono text-xs text-text-lcd" aria-live="polite">{fmt(now)}{current >= 0 ? ` · ${arr.parts[current].label}` : ""}</span>}
            <label className="ml-auto flex items-center gap-2 text-xs text-text-muted-steel">Your track<input type="range" min={0} max={1} step={0.05} value={trackVol} onChange={(e) => setTrackVol(+e.target.value)} className="w-20 accent-[var(--accent-cyan)]" /></label>
            <label className="flex items-center gap-2 text-xs text-text-muted-steel">Guitar<input type="range" min={0} max={1} step={0.05} value={gtrVol} onChange={(e) => setGtrVol(+e.target.value)} className="w-20" /></label>
          </div>

          <ol className="grid gap-1.5 sm:grid-cols-2" aria-label="Song sections">
            {arr.parts.map((p, i) => (
              <li key={i}><button type="button" aria-pressed={sel === i} onClick={() => setSel(i)}
                className={`w-full rounded-sm border p-2.5 text-left ${sel === i ? "border-accent-cyan bg-accent-cyan/10" : current === i ? "border-accent-amber" : "border-surface-border hover:border-accent-cyan/40"}`}>
                <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-text-lcd">{p.label}</span><span className="font-mono text-[11px] text-text-muted-steel">{fmt(p.startSec)}–{fmt(p.endSec)}</span></div>
                <div className={`mt-0.5 text-xs ${p.role === "solo" ? "text-accent-amber" : "text-text-muted-steel"}`}>{p.role === "solo" ? "🎸 Lead solo · " : ""}{p.idea}</div>
              </button></li>
            ))}
          </ol>

          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Solo style">
              {LEVELS.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)}
                  className={`rounded-sm border p-2.5 text-left ${level === l.id ? "border-accent-cyan bg-accent-cyan/10" : "border-surface-border hover:border-accent-cyan/40"}`}>
                  <div className="text-sm font-medium text-text-lcd">{l.label}</div><div className="text-xs text-text-muted-steel">{l.hint}</div>
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1 text-xs text-text-muted-steel">Solo goes in
              <select value={soloIdx} onChange={(e) => setSoloAt(+e.target.value)} className="h-9 rounded-sm border border-surface-border bg-surface-base px-2 text-sm text-text-lcd">
                {sections.map((s, i) => <option key={i} value={i}>{s.label} ({fmt(s.startSec)})</option>)}
              </select>
            </label>
          </div>

          {part && (<section aria-label={`${part.label} tab`} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="font-mono text-xs uppercase text-accent-amber">{part.label} · {part.bars} bars · starts {fmt(part.startSec)}</div>
              <button type="button" onClick={playing === `part-${sel}` ? stop : playPart} className="ml-auto inline-flex items-center gap-1.5 rounded-sm border border-accent-cyan/50 px-3 py-1.5 text-xs text-accent-cyan">
                {playing === `part-${sel}` ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{playing === `part-${sel}` ? "Stop" : "Play this section (2-bar lead-in)"}</button>
            </div>
            <div className="space-y-2">
              {tab.slice(0, 16).map((t, i) => (
                <figure key={i}><figcaption className="mb-1 font-mono text-[10px] uppercase text-text-muted-steel">Bar {i + 1}</figcaption>
                  <pre className="overflow-x-auto rounded-sm border border-surface-border bg-surface-base p-3 font-mono text-[12px] leading-5 text-text-lcd">{t}</pre></figure>
              ))}
              {tab.length > 16 && <p className="text-xs text-text-muted-steel">+{tab.length - 16} more bars — included in Copy tab and MIDI.</p>}
            </div>
          </section>)}
          <p className="text-[11px] text-text-muted-steel">Strings top to bottom: {[...STRING_NAMES].reverse().join(" ")} · h hammer-on · p pull-off · / slide · b bend · ~ vibrato · each dash group = one 16th note</p>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => { stop(); setSeed((s) => s + 1); }} className="inline-flex items-center gap-1.5 rounded-sm border border-surface-border px-3 py-2 text-xs text-text-lcd"><Shuffle className="h-3.5 w-3.5" />New ideas</button>
            <button type="button" onClick={downloadMidi} className="inline-flex items-center gap-1.5 rounded-sm border border-surface-border px-3 py-2 text-xs text-text-lcd"><Download className="h-3.5 w-3.5" />Download whole-song MIDI</button>
            <button type="button" onClick={copyTab} className="inline-flex items-center gap-1.5 rounded-sm border border-surface-border px-3 py-2 text-xs text-text-lcd"><Copy className="h-3.5 w-3.5" />Copy tab</button>
          </div>
          <p className="text-[11px] text-text-muted-steel">Tip: drag the MIDI onto a guitar track in BandLab at bar 1 with the project tempo set to {arr.bpm} BPM — every part lands on its section. Notes follow the main scale shape, not each chord change, so trust your ears and nudge notes that clash.</p>
        </div>
      </div>
    </div>
  );
}

/** Header button that opens the arranger. */
export function GuitarArrangerButton({ audio, trackId }: { audio: AudioMetrics | null; trackId: string }) {
  const [open, setOpen] = useState(false);
  return (<>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-sm border border-accent-cyan/50 px-3 py-2 text-sm text-accent-cyan hover:bg-accent-cyan/10"><Guitar className="h-4 w-4" />Write guitar part</button>
    {open && <SoloArchitect audio={audio} trackId={trackId} onClose={() => setOpen(false)} />}
  </>);
}
