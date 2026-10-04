import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

const STEMS = [
  { key: "vocals", name: "Vocals / Mid", detail: "1.2–4.5 kHz · LR4" },
  { key: "drums", name: "Drums / Punch", detail: "100 Hz–1.2 kHz · LR4" },
  { key: "bass", name: "Bass / Sub", detail: "< 100 Hz · LR4" },
  { key: "inst", name: "Instruments / Air", detail: "> 4.5 kHz · LR4" },
] as const;

type Graph = { ctx: AudioContext; gains: GainNode[]; analysers: AnalyserNode[] };
// One MediaElementSource per audio element, ever.
const graphs = new WeakMap<HTMLAudioElement, Graph>();

function build(el: HTMLAudioElement): Graph {
  const existing = graphs.get(el);
  if (existing) return existing;
  const ctx = new AudioContext();
  // The source feeds ONLY the crossover filters — never the destination directly.
  const src = ctx.createMediaElementSource(el);
  // 4th-order Linkwitz-Riley = two cascaded Butterworth biquads (Q 0.707), -24 dB/oct.
  const lr4 = (type: "lowpass" | "highpass", freq: number, input: AudioNode): AudioNode => {
    let node: AudioNode = input;
    for (let k = 0; k < 2; k++) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = Math.SQRT1_2; node.connect(b); node = b; }
    return node;
  };
  const bass = lr4("lowpass", 100, src);
  const drums = lr4("lowpass", 1200, lr4("highpass", 100, src));
  const vocals = lr4("lowpass", 4500, lr4("highpass", 1200, src));
  const inst = lr4("highpass", 4500, src);
  const master = ctx.createGain();
  master.connect(ctx.destination);
  const gains: GainNode[] = [], analysers: AnalyserNode[] = [];
  for (const node of [vocals, drums, bass, inst]) {
    const g = ctx.createGain(); const a = ctx.createAnalyser(); a.fftSize = 512;
    node.connect(g); g.connect(a); g.connect(master);
    gains.push(g); analysers.push(a);
  }
  const graph = { ctx, gains, analysers };
  graphs.set(el, graph);
  return graph;
}

export function StemMixer({ audio, playing }: { audio: HTMLAudioElement | null; playing: boolean }) {
  const [levels, setLevels] = useState([100, 100, 100, 100]);
  const [mute, setMute] = useState([false, false, false, false]);
  const [solo, setSolo] = useState([false, false, false, false]);
  const [meters, setMeters] = useState([0, 0, 0, 0]);
  const [error, setError] = useState<string | null>(null);
  const graph = useRef<Graph | null>(null);

  useEffect(() => {
    if (!audio) return;
    try { graph.current = build(audio); setError(null); } catch { setError("The stem mixer isn't supported in this browser."); }
    const resume = () => { void graph.current?.ctx.resume().catch(() => {}); };
    audio.addEventListener("play", resume);
    return () => {
      audio.removeEventListener("play", resume);
      // Leaving the page: stop sound and release the audio engine so nothing keeps playing.
      // An element can only ever be wired once, so suspend (not close); the WeakMap frees it with the element.
      try { audio.pause(); } catch { /* ignore */ }
      const g = graphs.get(audio);
      if (g && g.ctx.state === "running") void g.ctx.suspend().catch(() => {});
      graph.current = null;
    };
  }, [audio]);

  useEffect(() => {
    const g = graph.current; if (!g) return;
    const anySolo = solo.some(Boolean);
    const now = g.ctx.currentTime;
    g.gains.forEach((node, i) => {
      const on = !mute[i] && (!anySolo || solo[i]);
      node.gain.cancelScheduledValues(now);
      if (on) node.gain.setTargetAtTime(levels[i] / 100, now, 0.01);
      else node.gain.setValueAtTime(0, now); // hard silence
    });
  }, [levels, mute, solo, audio]);

  useEffect(() => {
    const g = graph.current;
    if (!playing || !g) { setMeters([0, 0, 0, 0]); return; }
    let raf = 0;
    const buf = new Float32Array(512);
    const tick = () => {
      setMeters(g.analysers.map(a => { a.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; const rms = Math.sqrt(s / buf.length); return Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-9) + 60) / 60)); }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, audio]);

  const toggle = (set: typeof setMute, i: number) => set(prev => prev.map((v, j) => (j === i ? !v : v)));

  return (
    <section aria-label="Stem mixer" className="mt-6 border-t border-surface-border pt-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-mono text-xs uppercase text-text-lcd">Stem mixer · live</h4>
        <span className="font-mono text-[10px] uppercase text-text-muted-steel">24 dB/oct crossover · muted channels fully silent · frequency split, not neural stems</span>
      </div>
      {error && <p role="alert" className="mb-3 text-xs text-accent-amber">{error}</p>}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-surface-border bg-surface-border md:grid-cols-4">
        {STEMS.map((stem, i) => {
          const anySolo = solo.some(Boolean);
          const live = !mute[i] && (!anySolo || solo[i]);
          return (
            <div key={stem.key} className="flex flex-col gap-3 bg-surface-panel p-4">
              <div>
                <div className={`font-mono text-[11px] uppercase ${live ? "text-text-lcd" : "text-text-muted-steel"}`}>{stem.name}</div>
                <div className="font-mono text-[9px] uppercase text-text-muted-steel">{stem.detail}</div>
              </div>
              <div className="flex h-28 items-stretch gap-3">
                <div className="relative w-2 overflow-hidden bg-surface-base" role="meter" aria-label={`${stem.name} level`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(meters[i] * 100)}>
                  <div className={`absolute inset-x-0 bottom-0 ${meters[i] > 0.92 ? "bg-destructive" : "bg-accent-cyan"}`} style={{ height: `${live ? meters[i] * 100 : 0}%` }} />
                </div>
                <input type="range" min={0} max={150} step={1} value={levels[i]} aria-label={`${stem.name} fader`} disabled={!audio}
                  onChange={e => { const v = Number(e.target.value); setLevels(prev => prev.map((x, j) => (j === i ? v : x))); }}
                  className="h-28 flex-1 cursor-pointer accent-accent-cyan [writing-mode:vertical-lr] [direction:rtl]" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs tabular-nums text-text-lcd">{levels[i]}%</span>
                <div className="flex gap-1">
                  <Button type="button" size="sm" variant="ghost" aria-pressed={mute[i]} disabled={!audio} onClick={() => toggle(setMute, i)} className={`h-7 w-7 rounded-sm p-0 font-mono text-xs ${mute[i] ? "bg-accent-amber text-surface-base hover:bg-accent-amber/80" : "border border-surface-border text-text-muted-steel"}`}>M</Button>
                  <Button type="button" size="sm" variant="ghost" aria-pressed={solo[i]} disabled={!audio} onClick={() => toggle(setSolo, i)} className={`h-7 w-7 rounded-sm p-0 font-mono text-xs ${solo[i] ? "bg-accent-cyan text-surface-base hover:bg-accent-cyan/80" : "border border-surface-border text-text-muted-steel"}`}>S</Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
