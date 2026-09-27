import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Pause, Play, Volume2, VolumeX } from "lucide-react";
import type { AudioMetrics } from "@/lib/analysis.server";
import type { FullAnalysis } from "@/lib/analysis-types";
import { getTrackAudioUrl } from "@/lib/analysis.functions";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/components/TrackScrubber";

type Props = {
  audio?: AudioMetrics | null;
  result: FullAnalysis;
  trackId: string | null;
  durationSeconds: number | null;
};

export function PhaseOneDiagnostic({ audio, result, trackId, durationSeconds }: Props) {
  const player = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(trackId));
  const [duration, setDuration] = useState(durationSeconds ?? 0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [waveform, setWaveform] = useState<number[]>([]);

  const sections = useMemo(() => (audio?.sections ?? [])
    .filter((s) => Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && s.endSec > s.startSec)
    .sort((a, b) => a.startSec - b.startSec), [audio]);
  const timelineEnd = Math.max(duration, durationSeconds ?? 0, ...sections.map((s) => s.endSec), 1);

  useEffect(() => {
    let active = true;
    if (!trackId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getTrackAudioUrl({ data: { trackId } }).then((signed) => {
      if (active) setUrl(signed.url);
    }).catch(() => {
      if (active) setAudioError("Audio is unavailable right now.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [trackId]);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const controller = new AbortController();
    let context: AudioContext | undefined;
    (async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return;
        context = new AudioContext();
        const decoded = await context.decodeAudioData(await response.arrayBuffer());
        const channel = decoded.getChannelData(0);
        const count = 180;
        const values = Array.from({ length: count }, (_, i) => {
          const from = Math.floor(i * channel.length / count);
          const to = Math.floor((i + 1) * channel.length / count);
          const stride = Math.max(1, Math.floor((to - from) / 120));
          let peak = 0;
          for (let j = from; j < to; j += stride) peak = Math.max(peak, Math.abs(channel[j]));
          return peak;
        });
        if (!cancelled) setWaveform(values);
      } catch {
        if (!cancelled) setWaveform([]);
      } finally {
        void context?.close();
      }
    })();
    return () => { cancelled = true; controller.abort(); void context?.close(); };
  }, [url]);

  const activeIndex = sections.findIndex((s) => time >= s.startSec && time < s.endSec);
  const section = sections[activeIndex] ?? null;
  const previewSection = sections[hovered ?? activeIndex] ?? null;
  // A legacy value of 1 is ambiguous (a fractional scale or 1/100). Do not relabel it as 82/100.
  const energy = audio?.energy != null && Number.isInteger(audio.energy) && audio.energy >= 2 && audio.energy <= 100 ? audio.energy : null;

  function seek(t: number) {
    const el = player.current;
    const next = Math.max(0, Math.min(t, el?.duration && Number.isFinite(el.duration) ? el.duration : timelineEnd));
    setTime(next);
    if (el) el.currentTime = next;
  }

  async function play() {
    if (!player.current || !url) return;
    try {
      await player.current.play();
      setAudioError(null);
    } catch {
      setAudioError("Playback could not start. Try pressing play again.");
    }
  }

  function selectSection(index: number) {
    const s = sections[index];
    if (!s) return;
    setExpanded(false);
    seek(s.startSec);
    void play();
  }

  const inferred = [
    { label: "BPM", value: audio?.bpm != null && Number.isFinite(audio.bpm) ? String(Math.round(audio.bpm)) : "--" },
    { label: "Key", value: audio?.musicalKey || "--" },
    { label: "Energy", value: energy != null ? `${energy} / 100` : "--", meter: energy },
    { label: "Mood", value: result.phase1.moodSignature?.join(" · ") || "--" },
  ];

  return (
    <div className="space-y-8 bg-studio-canvas text-studio-white">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-studio-line pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase text-studio-cyan">01 / Sonic diagnostic</p>
          <h2 className="mt-2 text-2xl font-semibold md:text-3xl">Inside the recording</h2>
        </div>
        <span className="font-mono text-xs text-studio-steel">SIGNAL / ANALYSIS</span>
      </header>

      <div className="overflow-hidden rounded-md border border-studio-line bg-studio-panel">
        <div className="flex items-center justify-between border-b border-studio-line px-5 py-3 font-mono text-[10px] uppercase text-studio-steel">
          <span>UNMUTE / DIAGNOSTIC DISPLAY</span><span className="text-studio-cyan">AI + DSP</span>
        </div>
        <div className="grid lg:grid-cols-[1.15fr_1fr]">
          <section className="border-b border-studio-line p-5 lg:border-b-0 lg:border-r lg:p-7" aria-label="AI inferred profile">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h3 className="font-mono text-xs uppercase text-studio-white">AI Inferred Profile</h3>
              <span className="font-mono text-[10px] text-studio-steel">NOT A DSP MEASUREMENT</span>
            </div>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-studio-line bg-studio-line">
              {inferred.map((item) => (
                <div key={item.label} className="min-h-24 bg-studio-panel p-4">
                  <div className="font-mono text-[10px] uppercase text-studio-steel">{item.label}</div>
                  <div className="mt-3 break-words font-mono text-lg leading-snug text-studio-white md:text-xl">{item.value}</div>
                   {item.label === "Energy" && <><div role="meter" aria-label="AI-inferred energy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.meter ?? undefined} aria-valuetext={item.meter == null ? "Unscored" : `${item.meter} out of 100`} className="mt-3 h-1 overflow-hidden bg-studio-line"><div className="h-full bg-studio-cyan" style={{ width: `${item.meter ?? 0}%` }} /></div>{item.meter == null && <span className="mt-1 block font-mono text-[10px] text-studio-steel">AI estimate needs review</span>}</>}
                </div>
              ))}
            </div>
            <div className="mt-5 border-t border-studio-line pt-4">
              <div className="font-mono text-[10px] uppercase text-studio-steel">Genre DNA · AI reading</div>
              <p className="mt-2 text-sm leading-relaxed text-studio-white">{result.phase1.genreReading.verdict || "--"}</p>
            </div>
          </section>
          <section className="p-5 lg:p-7" aria-label="Measured audio metrics">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-xs uppercase text-studio-white">Measured Audio</h3>
              <span className="rounded-sm border border-studio-line px-2 py-1 font-mono text-[10px] text-studio-steel">Requires audio DSP pass</span>
            </div>
            <div className="divide-y divide-studio-line border-y border-studio-line">
              {[["Integrated LUFS", "LUFS-I"], ["Dynamic Range delta", "dB"], ["True Peak", "dBTP"]].map(([label, unit]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-5">
                  <span className="text-xs text-studio-steel">{label}</span>
                  <span className="font-mono text-xl tabular-nums text-studio-white">-- <span className="text-xs text-studio-steel">{unit}</span></span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <section aria-label="Sonic arrangement timeline">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div><h3 className="text-lg font-semibold">Sonic timeline</h3><p className="mt-1 text-xs text-studio-steel">Arrangement positions are AI-inferred; markers indicate section transitions, not measured transients.</p></div>
          <span className="font-mono text-xs tabular-nums text-studio-steel">{formatTime(time)} / {formatTime(duration || timelineEnd)}</span>
        </div>
        <div className="rounded-md border border-studio-line bg-studio-panel p-4 md:p-6">
          {url && <audio ref={player} src={url} preload="metadata" playsInline onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => setAudioError("Audio couldn't be loaded. Try reloading this report.")} />}
          <div className="mb-4 flex items-center gap-3">
            <Button type="button" size="icon" title={playing ? "Pause" : "Play"} aria-label={playing ? "Pause" : "Play"} disabled={!url} onClick={() => { if (playing) player.current?.pause(); else void play(); }} className="h-10 w-10 shrink-0 bg-studio-cyan text-studio-canvas hover:bg-studio-cyan/80 disabled:opacity-40">{playing ? <Pause /> : <Play />}</Button>
            <Button type="button" size="icon" variant="ghost" title={muted ? "Unmute" : "Mute"} aria-label={muted ? "Unmute" : "Mute"} disabled={!url} onClick={() => { setMuted((value) => { if (player.current) player.current.muted = !value; return !value; }); }} className="h-10 w-10 shrink-0 text-studio-steel hover:bg-studio-line hover:text-studio-white">{muted ? <VolumeX /> : <Volume2 />}</Button>
            <input type="range" aria-label="Scrub audio" min={0} max={Math.max(1, duration || timelineEnd)} step={0.1} value={Math.min(time, duration || timelineEnd)} onChange={(e) => seek(Number(e.target.value))} className="min-w-0 flex-1 cursor-pointer accent-studio-cyan" />
          </div>
          {audioError && <p role="alert" className="mb-3 text-xs text-studio-amber">{audioError}</p>}
          {!url && !audioError && <p className="mb-3 text-xs text-studio-steel">{loading ? "Loading audio…" : "Audio is unavailable for this report."}</p>}
           <div className="flex min-h-10 flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-studio-line py-2 font-mono text-xs" aria-live="polite">
             <span className="text-studio-white">{previewSection?.label ?? "Arrangement"}</span>
             <span className="text-studio-amber">{previewSection ? `${formatTime(previewSection.startSec)}–${formatTime(previewSection.endSec)}` : "Select a section"}</span>
           </div>
           <div className="relative h-6 border-b border-studio-line font-mono text-[10px] tabular-nums text-studio-steel">
             {[0, 0.25, 0.5, 0.75, 1].map((part) => (
               <span key={part} className="absolute bottom-1 -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: `${part * 100}%` }}>{formatTime(part * timelineEnd)}</span>
             ))}
           </div>
           <div className="relative mt-3 h-24 overflow-hidden border border-studio-line bg-studio-canvas md:h-28">
             {waveform.length > 0 && <svg className="pointer-events-none absolute inset-0 h-full w-full text-studio-steel/35" viewBox="0 0 900 100" preserveAspectRatio="none" aria-label="Waveform sampled from the uploaded audio" role="img">
               {waveform.map((peak, i) => <rect key={i} x={i * 5 + 1} y={50 - Math.max(2, peak * 42)} width="2.5" height={Math.max(4, peak * 84)} fill={i / waveform.length <= time / timelineEnd ? "var(--studio-cyan)" : "currentColor"} />)}
             </svg>}
            {sections.map((s, i) => (
               <Button key={`${s.startSec}-${i}`} type="button" variant="ghost" title={`${s.label} · ${formatTime(s.startSec)}–${formatTime(s.endSec)}`} aria-label={`Play ${s.label} from ${formatTime(s.startSec)} to ${formatTime(s.endSec)}`} aria-pressed={activeIndex === i} onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(i)} onBlur={() => setHovered(null)} onClick={() => selectSection(i)}
                 className={`absolute top-0 h-full min-w-0 rounded-none border-l border-studio-amber/60 p-0 hover:bg-studio-cyan/10 focus-visible:z-10 focus-visible:ring-studio-cyan ${activeIndex === i ? "bg-studio-cyan/10" : "bg-transparent"}`}
                style={{ left: `${Math.max(0, Math.min(100, s.startSec / timelineEnd * 100))}%`, width: `${Math.max(0, Math.min(timelineEnd, s.endSec) - Math.max(0, s.startSec)) / timelineEnd * 100}%` }}>
                 <span className="sr-only">{s.label} · {formatTime(s.startSec)}–{formatTime(s.endSec)}</span>
              </Button>
            ))}
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-studio-cyan" style={{ left: `${Math.min(100, time / timelineEnd * 100)}%` }} />
            {sections.length === 0 && <div className="flex h-full items-center px-4 text-xs text-studio-steel">No arrangement sections were returned for this track.</div>}
          </div>
           </div>
          <p className="mt-3 font-mono text-[10px] uppercase text-studio-steel">Amber = inferred section boundary <span className="mx-2">/</span> Cyan = audio playhead</p>
        </div>
      </section>

      <div className="border-l-2 border-studio-amber pl-5">
        <div className="font-mono text-[10px] uppercase text-studio-amber">{section ? `${section.label} / ${formatTime(section.startSec)}–${formatTime(section.endSec)}` : "Track finding"}</div>
        <p className="mt-2 text-lg font-medium leading-relaxed text-studio-white">{section?.note || result.phase1.theme}</p>
        <Button type="button" variant="ghost" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)} className="mt-3 -ml-3 text-xs text-studio-steel hover:bg-studio-panel hover:text-studio-white">Why this? <ChevronDown className={`transition-transform ${expanded ? "rotate-180" : ""}`} /></Button>
        {expanded && <p className="max-w-2xl border-t border-studio-line pt-4 text-sm leading-relaxed text-studio-steel">{section ? `AI-inferred arrangement: ${section.label} from ${formatTime(section.startSec)} to ${formatTime(section.endSec)}. ${audio?.productionNotes || result.phase1.producerNote}` : audio?.productionNotes || result.phase1.producerNote}</p>}
      </div>
    </div>
  );
}