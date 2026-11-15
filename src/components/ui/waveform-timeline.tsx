import type { CSSProperties, ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatTime } from "@/components/TrackScrubber";

export const SECTION_TAGS = ["Intro", "Verse", "Pre-Chorus / Build", "Chorus / Hook", "Drop", "Bridge / Breakdown", "Outro"] as const;
export const isHookTag = (label: string) => /chorus|hook|drop/i.test(label);

/** Number repeated Verse/Chorus/Drop tags by order (Verse 1, Verse 2…). */
function numbered(tag: string, index: number, sections: { label: string }[]) {
  if (!/^(Verse|Chorus \/ Hook|Drop)$/.test(tag)) return tag;
  const base = tag.split(" ")[0];
  const before = sections.slice(0, index).filter((s) => s.label.startsWith(base)).length;
  return before === 0 ? tag : tag === "Chorus / Hook" ? `Chorus ${before + 1}` : `${base} ${before + 1}`;
}

type TimelineSection = {
  label: string;
  startSec: number;
  endSec: number;
  bands?: { sub: number; bass: number; mid: number; high: number } | null;
};

const LANES = [
  { key: "sub", name: "Sub / Low", range: "20–80 Hz" },
  { key: "bass", name: "Bass / Punch", range: "80–250 Hz" },
  { key: "mid", name: "Mid / Core", range: "250 Hz–4 kHz" },
  { key: "high", name: "High / Air", range: "4–20 kHz" },
] as const;

type WaveformTimelineProps = {
  waveform: number[];
  sections: TimelineSection[];
  time: number;
  timelineEnd: number;
  activeIndex: number;
  onSelectSection: (index: number) => void;
  onHoverSection: (index: number | null) => void;
  emptyMessage?: ReactNode;
  /** Drag a boundary; sec=null resets it; free=true skips bar snapping. */
  onMoveBoundary?: (index: number, sec: number | null, free?: boolean) => void;
  /** Change a section's arrangement tag (local only, no re-analysis). */
  onRelabel?: (index: number, label: string) => void;
};

/** Playback texture from decoded audio; marker positions come from supplied section timestamps. */
export function WaveformTimeline({ waveform, sections, time, timelineEnd, activeIndex, onSelectSection, onHoverSection, onMoveBoundary, onRelabel, emptyMessage = "No arrangement sections were returned for this track." }: WaveformTimelineProps) {
  const summary = sections.length
    ? `Arrangement, ${formatTime(timelineEnd)} long, ${sections.length} sections: ` + sections.map((s, i) => `${numbered(s.label, i, sections)} from ${formatTime(s.startSec)} to ${formatTime(s.endSec)}${isHookTag(s.label) ? " (hook)" : ""}`).join("; ") + "."
    : "No arrangement sections available.";
  return (
    <>
      <p className="sr-only">{summary}</p>
      <div className="relative h-6 border-b border-surface-border font-mono text-xs tabular-nums text-text-muted-steel">
        {[0, 0.25, 0.5, 0.75, 1].map((part) => (
          <span key={part} className="absolute bottom-1 -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: `${part * 100}%` }}>{formatTime(part * timelineEnd)}</span>
        ))}
      </div>
      <div className="relative mt-3 h-32 overflow-hidden border border-surface-border bg-surface-base md:h-36">
        {waveform.length > 0 && <svg className="pointer-events-none absolute inset-x-0 bottom-0 top-7 h-[calc(100%-1.75rem)] w-full text-text-muted-steel/35" viewBox="0 0 900 100" preserveAspectRatio="none" aria-label="Waveform sampled from the uploaded audio" role="img">
          {waveform.map((peak, i) => <rect key={i} x={i * 5 + 1} y={50 - Math.max(2, peak * 42)} width="2.5" height={Math.max(4, peak * 84)} fill={i / waveform.length <= time / timelineEnd ? "var(--studio-cyan)" : "currentColor"} />)}
        </svg>}
        {sections.map((s, i) => {
          const chorus = isHookTag(s.label);
          return (
          <Button key={`${s.startSec}-${i}`} type="button" variant="ghost" title={`${s.label} · ${formatTime(s.startSec)}–${formatTime(s.endSec)}`} aria-label={`Play ${s.label} from ${formatTime(s.startSec)} to ${formatTime(s.endSec)}`} aria-pressed={activeIndex === i} onMouseEnter={() => onHoverSection(i)} onMouseLeave={() => onHoverSection(null)} onFocus={() => onHoverSection(i)} onBlur={() => onHoverSection(null)} onClick={() => onSelectSection(i)}
            className={`absolute top-0 h-full min-w-0 rounded-none p-0 hover:bg-accent-cyan/10 focus-visible:z-10 focus-visible:ring-accent-cyan ${activeIndex === i ? "bg-accent-cyan/10" : chorus ? "bg-accent-amber/[0.07]" : "bg-transparent"}`}
            style={{ left: `${Math.max(0, Math.min(100, s.startSec / timelineEnd * 100))}%`, width: `${Math.max(0, Math.min(timelineEnd, s.endSec) - Math.max(0, s.startSec)) / timelineEnd * 100}%` }}>
            {i > 0 && <span aria-hidden="true" className={`pointer-events-none absolute inset-y-0 left-0 w-px ${chorus || isHookTag(sections[i - 1]?.label ?? "") ? "bg-accent-amber" : "bg-text-lcd/70"}`} />}
            <span className="sr-only">{s.label} · {formatTime(s.startSec)}–{formatTime(s.endSec)}</span>
          </Button>
          );
        })}
        {sections.map((s, i) => {
          const chorus = isHookTag(s.label);
          const chipClass = `flex max-w-full items-center gap-1 truncate rounded-sm border px-1.5 py-0.5 font-mono text-xs uppercase tracking-wide ${chorus ? "border-accent-amber bg-accent-amber/15 text-accent-amber" : "border-text-muted-steel/50 bg-surface-panel text-text-muted-steel"}`;
          const content = <>{s.label}<span className="opacity-70">{formatTime(s.startSec)}</span></>;
          return (
            <div key={`chip-${i}`} className="absolute top-1 z-30 max-w-[calc(var(--w)-0.75rem)]" style={{ left: `calc(${Math.max(0, s.startSec / timelineEnd * 100)}% + 0.375rem)`, ["--w" as string]: `${Math.max(0, Math.min(timelineEnd, s.endSec) - Math.max(0, s.startSec)) / timelineEnd * 100}%` } as CSSProperties}>
              {onRelabel ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" aria-label={`Change tag for ${s.label}`} className={`${chipClass} hover:border-accent-cyan focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-cyan`}>
                      {content}<ChevronDown className="h-2.5 w-2.5 shrink-0" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="border-surface-border bg-surface-panel font-mono text-xs">
                    <DropdownMenuLabel className="text-xs uppercase text-text-muted-steel">Section tag</DropdownMenuLabel>
                    {SECTION_TAGS.map((tag) => (
                      <DropdownMenuItem key={tag} onSelect={() => onRelabel(i, numbered(tag, i, sections))} className={isHookTag(tag) ? "text-accent-amber" : "text-text-lcd"}>
                        {tag}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : <span className={`pointer-events-none ${chipClass}`} aria-hidden="true">{content}</span>}
            </div>
          );
        })}
        {onMoveBoundary && sections.map((s, i) => i === 0 ? null : (
          <div key={`h-${i}`} role="slider" tabIndex={0} aria-label={`Move start of ${s.label}`} aria-valuemin={0} aria-valuemax={Math.round(timelineEnd)} aria-valuenow={Math.round(s.startSec)}
            title={`Drag to move ${s.label} start (snaps to bars, hold Shift for free). Double-click to reset.`}
            className="absolute inset-y-0 z-20 w-3 -translate-x-1/2 cursor-col-resize touch-none hover:bg-accent-cyan/30 focus-visible:bg-accent-cyan/40 focus-visible:outline-none"
            style={{ left: `${s.startSec / timelineEnd * 100}%` }}
            onDoubleClick={() => onMoveBoundary(i, null)}
            onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); onMoveBoundary(i, s.startSec + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 0.1 : 2.5)); } }}
            onPointerDown={(e) => {
              e.preventDefault(); e.stopPropagation();
              const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
              const el = e.currentTarget; el.setPointerCapture(e.pointerId);
              const move = (ev: PointerEvent) => onMoveBoundary(i, Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)) * timelineEnd, ev.shiftKey);
              const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
              el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
            }}>
            <span aria-hidden="true" className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-text-lcd" />
          </div>
        ))}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent-cyan" style={{ left: `${Math.min(100, time / timelineEnd * 100)}%` }} />
        {sections.length === 0 && <div className="flex h-full items-center px-4 text-xs text-text-muted-steel">{emptyMessage}</div>}
      </div>
      {sections.some(s => s.bands) && <div className="mt-3 space-y-1" aria-label="Frequency band activity per section (measured)">
        {LANES.map(lane => {
          const max = Math.max(1, ...sections.map(s => s.bands?.[lane.key] ?? 0));
          return <div key={lane.key} className="flex items-center gap-2">
            <span className="w-28 shrink-0 font-mono text-xs uppercase text-text-muted-steel" title={lane.range}>{lane.name}</span>
            <div className="relative h-3 flex-1 bg-surface-base">
              {sections.map((s, i) => {
                const v = s.bands?.[lane.key];
                return <div key={i} title={`${s.label} · ${lane.name}: ${v != null ? `${v.toFixed(1)}% of section energy` : "not measured"}`} className={`absolute inset-y-0 border-l border-surface-border ${activeIndex === i ? "bg-accent-cyan" : "bg-text-muted-steel"}`}
                  style={{ left: `${s.startSec / timelineEnd * 100}%`, width: `${(Math.min(timelineEnd, s.endSec) - s.startSec) / timelineEnd * 100}%`, opacity: v != null ? 0.15 + 0.85 * (v / max) : 0.05 }} />;
              })}
            </div>
          </div>;
        })}
        <p className="font-mono text-xs uppercase text-text-muted-steel">Band activity = measured share of each section's spectral energy (brighter = more). Frequency bands, not separated stems.</p>
      </div>}
      <p className="mt-3 font-mono text-xs uppercase text-text-muted-steel">Section names are estimates; Chorus is anchored to the repeated hook <span className="mx-2">/</span> Cyan = audio playhead</p>
    </>
  );
}