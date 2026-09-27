import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/components/TrackScrubber";

type TimelineSection = {
  label: string;
  startSec: number;
  endSec: number;
};

type WaveformTimelineProps = {
  waveform: number[];
  sections: TimelineSection[];
  time: number;
  timelineEnd: number;
  activeIndex: number;
  onSelectSection: (index: number) => void;
  onHoverSection: (index: number | null) => void;
  emptyMessage?: ReactNode;
};

/** Playback texture from decoded audio; marker positions come from supplied section timestamps. */
export function WaveformTimeline({ waveform, sections, time, timelineEnd, activeIndex, onSelectSection, onHoverSection, emptyMessage = "No arrangement sections were returned for this track." }: WaveformTimelineProps) {
  return (
    <>
      <div className="relative h-6 border-b border-surface-border font-mono text-[10px] tabular-nums text-text-muted-steel">
        {[0, 0.25, 0.5, 0.75, 1].map((part) => (
          <span key={part} className="absolute bottom-1 -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: `${part * 100}%` }}>{formatTime(part * timelineEnd)}</span>
        ))}
      </div>
      <div className="relative mt-3 h-24 overflow-hidden border border-surface-border bg-surface-base md:h-28">
        {waveform.length > 0 && <svg className="pointer-events-none absolute inset-0 h-full w-full text-text-muted-steel/35" viewBox="0 0 900 100" preserveAspectRatio="none" aria-label="Waveform sampled from the uploaded audio" role="img">
          {waveform.map((peak, i) => <rect key={i} x={i * 5 + 1} y={50 - Math.max(2, peak * 42)} width="2.5" height={Math.max(4, peak * 84)} fill={i / waveform.length <= time / timelineEnd ? "var(--studio-cyan)" : "currentColor"} />)}
        </svg>}
        {sections.map((s, i) => (
          <Button key={`${s.startSec}-${i}`} type="button" variant="ghost" title={`${s.label} · ${formatTime(s.startSec)}–${formatTime(s.endSec)}`} aria-label={`Play ${s.label} from ${formatTime(s.startSec)} to ${formatTime(s.endSec)}`} aria-pressed={activeIndex === i} onMouseEnter={() => onHoverSection(i)} onMouseLeave={() => onHoverSection(null)} onFocus={() => onHoverSection(i)} onBlur={() => onHoverSection(null)} onClick={() => onSelectSection(i)}
            className={`absolute top-0 h-full min-w-0 rounded-none border-l border-accent-amber/60 p-0 hover:bg-accent-cyan/10 focus-visible:z-10 focus-visible:ring-accent-cyan ${activeIndex === i ? "bg-accent-cyan/10" : "bg-transparent"}`}
            style={{ left: `${Math.max(0, Math.min(100, s.startSec / timelineEnd * 100))}%`, width: `${Math.max(0, Math.min(timelineEnd, s.endSec) - Math.max(0, s.startSec)) / timelineEnd * 100}%` }}>
            <span className="sr-only">{s.label} · {formatTime(s.startSec)}–{formatTime(s.endSec)}</span>
          </Button>
        ))}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent-cyan" style={{ left: `${Math.min(100, time / timelineEnd * 100)}%` }} />
        {sections.length === 0 && <div className="flex h-full items-center px-4 text-xs text-text-muted-steel">{emptyMessage}</div>}
      </div>
      <p className="mt-3 font-mono text-[10px] uppercase text-text-muted-steel">Amber = inferred section boundary <span className="mx-2">/</span> Cyan = audio playhead</p>
    </>
  );
}