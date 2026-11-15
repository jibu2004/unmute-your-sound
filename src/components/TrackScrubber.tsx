import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, RotateCcw, Volume2, VolumeX, Zap, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const BAR_COUNT = 140;

export type TrackScrubberProps = {
  audioUrl: string | null;
  loading?: boolean;
  /** Message shown when there is no audio available. */
  emptyMessage?: string;
  hookStart: number;
  hookEnd: number;
  /** Used for the timeline before real metadata loads. */
  fallbackDuration?: number;
  seedLabel?: string;
  compact?: boolean;
  onTimeChange?: (t: number, duration: number, playing: boolean) => void;
  /** When set, the hook window loops and changing this key glides playback to the new window without stopping. */
  retargetKey?: string;
};

export function formatTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Plain-words time for screen readers, e.g. "1 minute 8 seconds". */
export function spokenTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const parts: string[] = [];
  if (m) parts.push(`${m} minute${m === 1 ? "" : "s"}`);
  if (s || !m) parts.push(`${s} second${s === 1 ? "" : "s"}`);
  return parts.join(" ");
}

/** Seek with a short volume dip so the jump doesn't click. */
function softSeek(el: HTMLAudioElement, t: number) {
  const vol = el.volume;
  el.volume = 0;
  try { el.currentTime = t; } catch { /* not ready */ }
  window.setTimeout(() => { el.volume = Math.max(vol * 0.5, 0); }, 5);
  window.setTimeout(() => { el.volume = vol; }, 12);
}

export function TrackScrubber({
  audioUrl,
  loading = false,
  emptyMessage = "No audio available for this track.",
  hookStart,
  hookEnd,
  fallbackDuration = 180,
  seedLabel = "unmute",
  compact = false,
  onTimeChange,
  retargetKey,
}: TrackScrubberProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [duration, setDuration] = useState(fallbackDuration);
  const [head, setHead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [muted, setMuted] = useState(false);
  const [loopHook, setLoopHook] = useState(false);
  const [ready, setReady] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const safeStart = Math.max(0, Math.min(hookStart, Math.max(0, duration - 1)));
  const safeEnd = Math.max(safeStart + 1, Math.min(hookEnd, duration));

  // Retarget the loop without stopping the transport: when the audition window changes mid-playback, glide to its start.
  const lastKey = useRef(retargetKey);
  useEffect(() => {
    if (retargetKey === undefined || lastKey.current === retargetKey) return;
    lastKey.current = retargetKey;
    const el = audioRef.current;
    if (el && !el.paused) softSeek(el, safeStart);
    else if (el) { try { el.currentTime = safeStart; } catch { /* not ready */ } }
    setHead(safeStart);
  }, [retargetKey, safeStart]);

  // Reset when the source changes.
  useEffect(() => {
    setHead(0);
    setPlaying(false);
    setReady(false);
    setBuffering(false);
    setError(null);
    if (!audioUrl) setDuration(fallbackDuration);
  }, [audioUrl, fallbackDuration]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    const onCanPlay = () => {
      onLoaded();
      setReady(true);
      setBuffering(false);
      setError(null);
    };
    const onTime = () => {
      if ((loopHook || retargetKey !== undefined) && !el.paused && el.currentTime >= safeEnd - 0.03) {
        softSeek(el, safeStart);
        setHead(safeStart);
        return;
      }
      setHead(el.currentTime);
    };
    const onPlay = () => { setPlaying(true); setBuffering(false); };
    const onPause = () => setPlaying(false);
    const onWaiting = () => setBuffering(true);
    const onEnded = () => {
      setPlaying(false);
      setHead(0);
    };
    const onError = () => {
      setReady(false);
      setBuffering(false);
      setPlaying(false);
      setError("Audio couldn't be loaded. Try reloading the page or re-uploading the track.");
    };

    el.addEventListener("loadedmetadata", onLoaded);
    el.addEventListener("canplay", onCanPlay);
    el.addEventListener("waiting", onWaiting);
    el.addEventListener("playing", onCanPlay);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);
    return () => {
      el.removeEventListener("loadedmetadata", onLoaded);
      el.removeEventListener("canplay", onCanPlay);
      el.removeEventListener("waiting", onWaiting);
      el.removeEventListener("playing", onCanPlay);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
    };
  }, [audioUrl, loopHook, safeStart, safeEnd, retargetKey]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    if (!audioUrl || ready || error) return;
    const timeout = window.setTimeout(() => {
      setError("Audio is taking too long to load. Try again.");
    }, 25000);
    return () => window.clearTimeout(timeout);
  }, [audioUrl, ready, error]);

  useEffect(() => {
    onTimeChange?.(head, duration, playing);
  }, [head, duration, playing, onTimeChange]);

  const seek = useCallback(
    (sec: number) => {
      const t = Math.max(0, Math.min(duration, sec));
      setHead(t);
      const el = audioRef.current;
      if (el) {
        try {
          el.currentTime = t;
        } catch {
          /* metadata not ready yet */
        }
      }
    },
    [duration],
  );

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect) return;
      const p = (clientX - rect.left) / rect.width;
      seek(p * duration);
    },
    [duration, seek],
  );

  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => seekFromClientX(e.clientX);
    const up = () => setDragging(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [dragging, seekFromClientX]);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el || !audioUrl || !ready) return;
    if (el.paused) {
      try {
        if (Math.abs(el.currentTime - head) > 0.25) el.currentTime = head;
        await el.play();
      } catch {
        setError("Playback was blocked by the browser. Tap play again.");
      }
    } else {
      el.pause();
    }
  }

  function jumpToHook() {
    seek(safeStart);
    const el = audioRef.current;
    if (!ready) return;
    if (el && el.paused) void el.play().catch(() => setError("Playback was blocked. Tap play again."));
  }

  const bars = useMemo(() => {
    const seed = hashString(seedLabel);
    return Array.from({ length: BAR_COUNT }).map((_, i) => {
      const n = noise(i, seed);
      const env = Math.sin((i / BAR_COUNT) * Math.PI);
      const v = 0.18 + n * 0.55 + env * 0.35;
      return Math.min(1, Math.max(0.08, v));
    });
  }, [seedLabel]);

  useEffect(() => {
    if (!ready) return;
    setAnnounce(playing ? `Playing from ${spokenTime(head)}` : `Paused at ${spokenTime(head)}`);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const pct = (sec: number) => (duration > 0 ? (sec / duration) * 100 : 0);
  const insideHook = head >= safeStart && head <= safeEnd;
  const disabled = !audioUrl || !ready;

  return (
    <div className="w-full">
      <p className="sr-only">{`Track ${spokenTime(duration)} long. Hook from ${formatTime(safeStart)} to ${formatTime(safeEnd)}.`}</p>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {audioUrl && (
        <audio ref={audioRef} src={audioUrl} preload="metadata" playsInline crossOrigin="anonymous" className="hidden" />
      )}

      {(loading || (audioUrl && !ready && !error) || buffering) && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-md border border-border/60 bg-card/60 p-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {buffering ? "Buffering audio…" : "Loading audio…"}
        </div>
      )}
      {!loading && !audioUrl && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-border/60 bg-card/60 p-3 text-sm text-muted-foreground">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{emptyMessage}</span>
        </div>
      )}
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
          {audioUrl && <Button type="button" variant="outline" size="sm" className="ml-auto shrink-0" onClick={() => {
            setReady(false);
            setBuffering(false);
            setError(null);
            audioRef.current?.load();
          }}>Retry</Button>}
        </div>
      )}

      <div className="mb-3 flex items-center justify-between text-xs uppercase tracking-[0.06em] text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: "var(--studio-amber)" }} />
          Hook {formatTime(safeStart)} → {formatTime(safeEnd)}
        </span>
        <span className="font-mono text-foreground/80">
          {formatTime(head)} / {formatTime(duration)}
        </span>
      </div>

      {/* Waveform / scrub track */}
        <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Track position"
        aria-disabled={disabled}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(head)}
        aria-valuetext={`${spokenTime(head)} of ${spokenTime(duration)}`}
        onPointerDown={(e) => {
          if (disabled) return;
          setDragging(true);
          seekFromClientX(e.clientX);
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          const step = e.shiftKey ? 15 : 5;
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            seek(head + step);
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            seek(head - step);
          } else if (e.key === "PageUp") {
            e.preventDefault();
            seek(head + 30);
          } else if (e.key === "PageDown") {
            e.preventDefault();
            seek(head - 30);
          } else if (e.key === "Home") {
            e.preventDefault();
            seek(0);
          } else if (e.key === "End") {
            e.preventDefault();
            seek(duration);
          } else if (e.key === " ") {
            e.preventDefault();
            void togglePlay();
          }
        }}
        className={`relative w-full cursor-pointer touch-none select-none overflow-hidden rounded-xl border border-border/40 bg-card/40 px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          compact ? "h-28" : "h-48 md:h-56"
        }`}
      >
        <span
          className="pointer-events-none absolute inset-y-0 rounded-md border border-highlight/50"
          style={{
            left: `${pct(safeStart)}%`,
            width: `${Math.max(1, pct(safeEnd) - pct(safeStart))}%`,
            background: "linear-gradient(180deg, color-mix(in srgb, var(--studio-amber) 12%, transparent), color-mix(in srgb, var(--studio-amber) 4%, transparent))",
            boxShadow: "0 0 40px color-mix(in srgb, var(--studio-amber) 18%, transparent) inset",
          }}
        />
        <div className="pointer-events-none absolute inset-0 flex items-center gap-[2px] px-3">
          {bars.map((v, i) => {
            const t = (i / BAR_COUNT) * duration;
            const inHook = t >= safeStart && t <= safeEnd;
            const played = t <= head;
            const reactive = playing && Math.abs(t - head) < 2.5;
            const colorBase = inHook
              ? "var(--studio-amber)"
              : played
                ? "var(--studio-cyan)"
                : "color-mix(in srgb, var(--studio-white) 32%, transparent)";
            return (
              <span
                key={i}
                className="w-[3px] rounded-full"
                style={{
                  height: `${v * 100 * (reactive ? 1.15 : 1)}%`,
                  background: colorBase,
                  opacity: inHook ? 1 : played ? 0.9 : 0.6,
                  boxShadow: inHook && reactive ? "0 0 8px color-mix(in srgb, var(--studio-amber) 80%, transparent)" : "none",
                  transition: "height 80ms linear, opacity 200ms ease",
                }}
              />
            );
          })}
        </div>
        <div className="pointer-events-none absolute inset-y-0" style={{ left: `${pct(head)}%` }}>
          <span className="absolute inset-y-0 w-[2px] bg-accent-cyan" />
          <span className="absolute -top-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-accent-cyan ring-4 ring-accent-cyan/10" />
          {insideHook && playing && (
            <span
              className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-cyan/10"
            />
          )}
        </div>
      </div>

      {/* Transport */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="button" size="icon"
          onClick={() => void togglePlay()}
          disabled={disabled}
          aria-label={playing ? "Pause" : "Play"}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-accent-cyan text-primary-foreground transition hover:bg-accent-cyan/80 disabled:opacity-40"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-[1px]" />}
        </Button>
        <Button type="button" variant="outline"
          onClick={jumpToHook}
          disabled={disabled}
          className="inline-flex items-center gap-2 rounded-md border border-highlight/40 bg-highlight/10 px-3 py-2 text-xs font-medium text-foreground transition hover:bg-highlight/20 disabled:opacity-40"
        >
          <Zap className="h-3.5 w-3.5" /> Jump to hook
        </Button>
        <Button type="button" variant="outline"
          onClick={() => {
            seek(0);
            audioRef.current?.pause();
          }}
          disabled={disabled}
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground transition hover:text-foreground disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Restart
        </Button>
        <Button type="button" variant="outline"
          onClick={() => setMuted((m) => !m)}
          disabled={disabled}
          aria-label={muted ? "Unmute" : "Mute"}
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground transition hover:text-foreground disabled:opacity-40"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          {muted ? "Muted" : "Audio"}
        </Button>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={loopHook}
            onChange={(e) => setLoopHook(e.target.checked)}
            className="h-3.5 w-3.5 accent-primary"
          />
          Loop hook
        </label>
        {ready && <span className="ml-auto text-xs text-muted-foreground">Drag the waveform to scrub</span>}
      </div>

    </div>
  );
}

function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function noise(i: number, seed: number) {
  const x = Math.sin(i * 12.9898 + seed * 0.0001) * 43758.5453;
  return x - Math.floor(x);
}
