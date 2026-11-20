import { useEffect, useMemo, useRef, useState } from "react";
import { Guitar, Play, Square, Download, Copy, Shuffle, X } from "lucide-react";
import { toast } from "sonner";
import type { AudioMetrics } from "@/lib/audio-metrics";
import { generateSolo, renderTab, soloToMidi, STRING_NAMES, type SoloLevel } from "@/lib/solo-architect";

const LEVELS: { id: SoloLevel; label: string; hint: string }[] = [
  { id: "beginner", label: "Beginner melodic", hint: "Few notes, easy to memorise" },
  { id: "blues", label: "Blues / rock", hint: "Bends, slides, hammer-ons" },
  { id: "shred", label: "Full shred", hint: "16th-note runs" },
];

/** Popup: in-key guitar solo tab built from the track's measured key and BPM. */
export function SoloArchitect({ audio, onClose }: { audio: AudioMetrics | null; onClose: () => void }) {
  const [level, setLevel] = useState<SoloLevel>("beginner");
  const [seed, setSeed] = useState(1);
  const [speed, setSpeed] = useState(0.5);
  const [playing, setPlaying] = useState(false);
  const ctx = useRef<AudioContext | null>(null);
  const timer = useRef<number | null>(null);
  const solo = useMemo(() => generateSolo({ key: audio?.musicalKey ?? null, bpm: audio?.bpm ?? null, level, seed }), [audio, level, seed]);
  const tab = useMemo(() => renderTab(solo), [solo]);
  const stop = () => { void ctx.current?.close(); ctx.current = null; if (timer.current) clearTimeout(timer.current); setPlaying(false); };
  useEffect(() => stop, []);

  function play() {
    stop();
    const ac = new AudioContext(); ctx.current = ac;
    const spb = 60 / (solo.bpm * speed); const t0 = ac.currentTime + 0.1;
    for (let b = 0; b < solo.bars * 4; b++) { // click
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = b % 4 ? 1000 : 1600;
      g.gain.setValueAtTime(0.08, t0 + b * spb); g.gain.exponentialRampToValueAtTime(0.0001, t0 + b * spb + 0.04);
      o.connect(g).connect(ac.destination); o.start(t0 + b * spb); o.stop(t0 + b * spb + 0.05);
    }
    for (const n of solo.notes) {
      const s = t0 + n.start * spb, d = Math.max(0.08, n.dur * spb);
      const o = ac.createOscillator(), g = ac.createGain(); o.type = "sawtooth";
      const f = 440 * 2 ** ((n.midi - 69) / 12);
      if (n.tech === "b") { o.frequency.setValueAtTime(f / 2 ** (2 / 12), s); o.frequency.linearRampToValueAtTime(f, s + Math.min(0.15, d / 2)); } else o.frequency.setValueAtTime(f, s);
      const lp = ac.createBiquadFilter(); lp.frequency.value = 2400;
      g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.18, s + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, s + d);
      o.connect(lp).connect(g).connect(ac.destination); o.start(s); o.stop(s + d + 0.02);
    }
    setPlaying(true);
    timer.current = window.setTimeout(stop, (solo.bars * 4 * spb + 0.5) * 1000);
  }
  function downloadMidi() {
    const url = URL.createObjectURL(new Blob([soloToMidi(solo) as BlobPart], { type: "audio/midi" }));
    const a = document.createElement("a"); a.href = url; a.download = `unmute-solo-${solo.root}-${level}.mid`; a.click(); URL.revokeObjectURL(url);
  }
  const header = `${solo.scaleName} · ${solo.bpm} BPM · ${LEVELS.find((l) => l.id === level)?.label}`;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-surface-base/80 p-2 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Solo Architect" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-surface-border bg-surface-panel shadow-2xl">
        <header className="flex items-center justify-between border-b border-surface-border px-4 py-3">
          <div className="flex items-center gap-2"><Guitar className="h-5 w-5 text-accent-cyan" /><span className="font-mono text-xs uppercase tracking-wider text-text-lcd">Solo Architect</span></div>
          <button type="button" autoFocus onClick={onClose} aria-label="Close Solo Architect" className="text-text-muted-steel hover:text-text-lcd"><X className="h-4 w-4" /></button>
        </header>
        <div className="space-y-4 overflow-y-auto p-4">
          <p className="text-xs text-text-muted-steel">Built from your track's measured key <span className="font-mono text-text-lcd">{audio?.musicalKey ?? "— (not detected, using E minor)"}</span> and tempo <span className="font-mono text-text-lcd">{audio?.bpm ? `${Math.round(audio.bpm)} BPM` : "— (using 100)"}</span>. Every note is in key.</p>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Skill level">
            {LEVELS.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)}
                className={`rounded-sm border p-3 text-left ${level === l.id ? "border-accent-cyan bg-accent-cyan/10" : "border-surface-border hover:border-accent-cyan/40"}`}>
                <div className="text-sm font-medium text-text-lcd">{l.label}</div><div className="text-xs text-text-muted-steel">{l.hint}</div>
              </button>
            ))}
          </div>
          <div className="font-mono text-xs uppercase text-accent-amber">{header}</div>
          <div className="space-y-3" aria-label="Guitar tab">
            {tab.map((t, i) => (
              <figure key={i}><figcaption className="mb-1 font-mono text-[10px] uppercase text-text-muted-steel">Bar {i + 1}</figcaption>
                <pre className="overflow-x-auto rounded-sm border border-surface-border bg-surface-base p-3 font-mono text-[12px] leading-5 text-text-lcd">{t}</pre></figure>
            ))}
          </div>
          <p className="text-[11px] text-text-muted-steel">Strings top to bottom: {[...STRING_NAMES].reverse().join(" ")} · h hammer-on · p pull-off · / slide · b bend · ~ vibrato · each dash group = one 16th note</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={playing ? stop : play} className="inline-flex items-center gap-1.5 rounded-sm bg-accent-cyan px-3 py-2 text-xs font-semibold text-surface-base">{playing ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{playing ? "Stop" : "Audition solo"}</button>
            <div className="flex overflow-hidden rounded-sm border border-surface-border text-xs" role="group" aria-label="Playback speed">
              {[0.5, 0.75, 1].map((s) => <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)} className={`px-2 py-2 ${speed === s ? "bg-accent-cyan/15 text-accent-cyan" : "text-text-muted-steel"}`}>{s * 100}%</button>)}
            </div>
            <button type="button" onClick={() => { stop(); setSeed((s) => s + 1); }} className="inline-flex items-center gap-1.5 rounded-sm border border-surface-border px-3 py-2 text-xs text-text-lcd"><Shuffle className="h-3.5 w-3.5" />New idea</button>
            <button type="button" onClick={downloadMidi} className="inline-flex items-center gap-1.5 rounded-sm border border-surface-border px-3 py-2 text-xs text-text-lcd"><Download className="h-3.5 w-3.5" />Download MIDI</button>
            <button type="button" onClick={() => { void navigator.clipboard.writeText(`${header}\n\n${tab.map((t, i) => `Bar ${i + 1}\n${t}`).join("\n\n")}`); toast.success("Tab copied"); }} className="inline-flex items-center gap-1.5 rounded-sm border border-surface-border px-3 py-2 text-xs text-text-lcd"><Copy className="h-3.5 w-3.5" />Copy tab</button>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-text-muted-steel">{solo.tips.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="text-[11px] text-text-muted-steel">Tip: drag the MIDI file onto a guitar or synth track in BandLab — it plays at {solo.bpm} BPM from bar 1.</p>
        </div>
      </div>
    </div>
  );
}
