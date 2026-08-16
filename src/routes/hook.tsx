import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, RotateCcw, Sparkles, ArrowLeft, ArrowRight, Zap, Volume2, VolumeX, AlertCircle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { FullAnalysis, HookAnalysis } from "@/lib/analyze.functions";
import { getAudioUrl, getAudioMeta } from "@/lib/audio-store";
import { getAnalysisResult, getLatestAnalysis, getTrackAudioUrl } from "@/lib/analysis.functions";

export const Route = createFileRoute("/hook")({
  validateSearch: (s: Record<string, unknown>): { job?: string } => ({
    job: typeof s.job === "string" ? s.job : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Hook analysis — UNMUTE" },
      { name: "description", content: "Locate the moments that hold attention." },
    ],
  }),
  component: HookPage,
});

const BAR_COUNT = 140;
const FALLBACK_HOOK: HookAnalysis = {
  hookLine: "Tell me how the silence sounds tonight",
  startSec: 48,
  endSec: 64,
  hookScore: 87,
  replayPotential: 81,
  reason: "Repeats with rising melodic contour and emotional payoff.",
};

function HookPage() {
  const navigate = useNavigate();
  const [analysis, setAnalysis] = useState<FullAnalysis | null>(null);
  const [trackName, setTrackName] = useState<string>("Untitled track");
  const [duration, setDuration] = useState(180); // seconds, falls back to estimate
  const [head, setHead] = useState(0); // seconds
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [muted, setMuted] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Load the stored AI analysis and a signed URL for the uploaded audio.
  const search = Route.useSearch();
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const jobId = search.job ?? (await getLatestAnalysis())?.jobId;
        if (!jobId) throw new Error("no analysis");
        const stored = await getAnalysisResult({ data: { jobId } });
        if (!active) return;
        setAnalysis(stored.result);
        setTrackName(stored.trackTitle);
        if (stored.durationSeconds) setDuration(stored.durationSeconds);
        else setDuration(Math.min(Math.max(stored.result.hook.endSec + 20, 120), 240));
        const signed = await getTrackAudioUrl({ data: { trackId: stored.trackId } });
        if (active && signed.url) setAudioUrl(signed.url);
      } catch {
        if (!active) return;
        const local = getAudioUrl();
        if (local) setAudioUrl(local);
        const meta = getAudioMeta();
        if (meta) setTrackName(meta.name.replace(/\.[^.]+$/, ""));
      }
    })();
    return () => {
      active = false;
    };
  }, [search.job]);

  const hook = analysis?.hook ?? FALLBACK_HOOK;

  // Clamp hook bounds to actual duration once known
  const safeStart = Math.max(0, Math.min(hook.startSec, duration - 1));
  const safeEnd = Math.max(safeStart + 1, Math.min(hook.endSec, duration));

  // Reset playhead when hook bounds or audio change
  useEffect(() => {
    setHead(safeStart);
    setPlaying(false);
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = safeStart;
      } catch {
        /* will retry after loadedmetadata */
      }
    }
  }, [safeStart, safeEnd, audioUrl]);

  // Audio element lifecycle: real playback drives the playhead
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onLoaded = () => {
      setAudioReady(true);
      setAudioError(null);
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
      try {
        el.currentTime = safeStart;
      } catch {
        /* ignore */
      }
    };
    const onTime = () => {
      const t = el.currentTime;
      if (t >= safeEnd - 0.02) {
        if (loop) {
          el.currentTime = safeStart;
        } else {
          el.pause();
          setPlaying(false);
          setHead(safeEnd);
          return;
        }
      }
      setHead(el.currentTime);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onError = () => {
      setAudioError("Audio failed to load. Re-upload the track to enable playback.");
      setAudioReady(false);
      setPlaying(false);
    };

    el.addEventListener("loadedmetadata", onLoaded);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("error", onError);

    return () => {
      el.removeEventListener("loadedmetadata", onLoaded);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("error", onError);
    };
  }, [audioUrl, safeStart, safeEnd, loop]);

  // Keep muted state in sync
  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  // Fallback simulation when no audio file is present
  useEffect(() => {
    if (audioUrl) return;
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setHead((h) => {
        const next = h + dt;
        if (next >= safeEnd) {
          if (loop) return safeStart;
          setPlaying(false);
          return safeEnd;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioUrl, playing, loop, safeStart, safeEnd]);

  // Generate a stable pseudo waveform shape from the track name
  const bars = useMemo(() => {
    const seed = hashString(trackName + (hook.hookLine || ""));
    return Array.from({ length: BAR_COUNT }).map((_, i) => {
      const n = noise(i, seed);
      const env = Math.sin((i / BAR_COUNT) * Math.PI);
      const v = 0.18 + n * 0.55 + env * 0.35;
      return Math.min(1, Math.max(0.08, v));
    });
  }, [trackName, hook.hookLine]);

  function pct(sec: number) {
    return (sec / duration) * 100;
  }
  function secFromPct(p: number) {
    return Math.max(0, Math.min(duration, (p / 100) * duration));
  }

  function seek(sec: number) {
    setHead(sec);
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = sec;
      } catch {
        /* ignore */
      }
    }
  }

  function onScrub(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const p = ((e.clientX - rect.left) / rect.width) * 100;
    seek(secFromPct(p));
  }

  async function togglePlay() {
    const el = audioRef.current;
    if (el && audioUrl) {
      if (el.paused) {
        if (el.currentTime < safeStart || el.currentTime >= safeEnd) {
          el.currentTime = safeStart;
        }
        try {
          await el.play();
        } catch (err) {
          console.error("audio play failed", err);
          setAudioError("Playback blocked. Tap play again to start.");
        }
      } else {
        el.pause();
      }
      return;
    }
    // simulation fallback
    if (head < safeStart || head >= safeEnd) setHead(safeStart);
    setPlaying((p) => !p);
  }

  const insideHook = head >= safeStart && head <= safeEnd;
  const inHookProgress = ((head - safeStart) / Math.max(0.001, safeEnd - safeStart)) * 100;


  return (
    <div className="min-h-screen">
      <AppHeader />
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="auto"
          playsInline
          className="hidden"
        />
      )}
      <main className="mx-auto max-w-6xl px-6 py-10">
        {!audioUrl && (
          <div className="mb-6 flex items-start gap-2 rounded-md border border-border/60 bg-card/60 p-3 text-sm text-muted-foreground">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              No audio loaded — playback is simulated.{" "}
              <Link to="/upload" className="text-primary underline-offset-4 hover:underline">
                Upload a track
              </Link>{" "}
              to hear the real hook.
            </span>
          </div>
        )}
        {audioError && (
          <div className="mb-6 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{audioError}</span>
          </div>
        )}
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 anim-fade-up">
          <div>
            <div className="flex items-center gap-2 text-xs uppercase tracking-[0.25em] text-highlight" style={{ color: "oklch(0.78 0.19 125)" }}>
              <Sparkles className="h-3.5 w-3.5" /> Phase · Hook analysis
            </div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">{trackName}</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
              The moment that holds attention. Scrub the waveform or hit play to hear the strongest hook section in isolation.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/insights"
              className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" /> Insights
            </Link>
            <Link
              to="/upload"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              New track <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Stat strip */}
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Hook score" value={`${Math.round(hook.hookScore)}`} suffix="/100" accent="highlight" />
          <Stat label="Replay potential" value={`${Math.round(hook.replayPotential)}`} suffix="/100" accent="primary" />
          <Stat label="Hook window" value={`${formatTime(safeStart)}–${formatTime(safeEnd)}`} accent="muted" />
          <Stat label="Duration" value={`${(safeEnd - safeStart).toFixed(1)}s`} accent="muted" />
        </div>

        {/* Waveform card */}
        <section className="relative mt-6 overflow-hidden rounded-2xl border border-border/60 glass-card p-5 md:p-8">
          {/* Hook badge */}
          <div className="mb-4 flex items-center justify-between text-[11px] uppercase tracking-[0.25em] text-muted-foreground">
            <span className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: "oklch(0.78 0.19 125)" }} />
              Hook region {formatTime(safeStart)} → {formatTime(safeEnd)}
            </span>
            <span className="font-mono text-foreground/80">{formatTime(head)} / {formatTime(duration)}</span>
          </div>

          {/* Waveform */}
          <div
            onClick={onScrub}
            className="relative h-48 w-full cursor-pointer select-none overflow-hidden rounded-xl border border-border/40 bg-card/40 px-3 md:h-56"
          >
            {/* Hook region overlay */}
            <span
              className="pointer-events-none absolute inset-y-0 rounded-md border border-highlight/50"
              style={{
                left: `${pct(safeStart)}%`,
                width: `${pct(safeEnd) - pct(safeStart)}%`,
                background:
                  "linear-gradient(180deg, oklch(0.78 0.19 125 / 0.12), oklch(0.78 0.19 125 / 0.04))",
                boxShadow: "0 0 40px oklch(0.78 0.19 125 / 0.18) inset",
              }}
            />
            {/* Bars */}
            <div className="absolute inset-0 flex items-center gap-[2px] px-3">
              {bars.map((v, i) => {
                const t = (i / BAR_COUNT) * duration;
                const inHook = t >= safeStart && t <= safeEnd;
                const played = t <= head;
                const reactive = playing && inHook && Math.abs(t - head) < 4;
                const colorBase = inHook
                  ? "oklch(0.78 0.19 125)"
                  : played
                    ? "oklch(0.69 0.18 145)"
                    : "oklch(0.96 0.005 250 / 0.32)";
                const h = v * 100 * (reactive ? 1.18 : 1);
                return (
                  <span
                    key={i}
                    className="w-[3px] rounded-full"
                    style={{
                      height: `${h}%`,
                      background: colorBase,
                      opacity: inHook ? 1 : played ? 0.9 : 0.65,
                      boxShadow:
                        inHook && reactive ? "0 0 8px oklch(0.78 0.19 125 / 0.8)" : "none",
                      transition: "height 80ms linear, opacity 200ms ease",
                    }}
                  />
                );
              })}
            </div>
            {/* Playhead */}
            <div
              className="pointer-events-none absolute inset-y-0"
              style={{ left: `calc(${pct(head)}% )` }}
            >
              <span className="absolute inset-y-0 w-[2px] bg-foreground/90" />
              <span className="absolute -top-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-foreground shadow-[0_0_0_4px_oklch(1_0_0_/_0.08)]" />
              {insideHook && (
                <span
                  className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{
                    background:
                      "radial-gradient(circle, oklch(0.78 0.19 125 / 0.35), transparent 70%)",
                    animation: "hook-pulse 1.2s ease-out infinite",
                  }}
                />
              )}
            </div>
          </div>

          {/* Hook progress + transport */}
          <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={togglePlay}
                aria-label={playing ? "Pause hook" : "Play hook"}
                className="group relative inline-flex h-12 w-12 items-center justify-center rounded-full text-background transition"
                style={{ background: "oklch(0.78 0.19 125)" }}
              >
                {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-[1px]" />}
                <span
                  className="absolute inset-0 rounded-full"
                  style={{
                    boxShadow: playing
                      ? "0 0 0 0 oklch(0.78 0.19 125 / 0.6)"
                      : "0 0 0 0 oklch(0.78 0.19 125 / 0)",
                    animation: playing ? "btn-ring 1.6s ease-out infinite" : "none",
                  }}
                />
              </button>
              <button
                onClick={() => {
                  seek(safeStart);
                  if (audioRef.current) audioRef.current.pause();
                  setPlaying(false);
                }}
                className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
              <button
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? "Unmute" : "Mute"}
                className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                {muted ? "Muted" : "Audio"}
              </button>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={loop}
                  onChange={(e) => setLoop(e.target.checked)}
                  className="h-3.5 w-3.5 accent-primary"
                />
                Loop hook
              </label>
            </div>

            <div className="min-w-[180px]">
              <div className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-wider text-muted-foreground">
                <span>In-hook progress</span>
                <span className="font-mono">{Math.max(0, Math.min(100, Math.round(inHookProgress)))}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-border/60">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(100, inHookProgress))}%`,
                    background: "linear-gradient(90deg, oklch(0.78 0.19 125), oklch(0.69 0.18 145))",
                    transition: "width 80ms linear",
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Hook detail */}
        <section className="mt-6 grid gap-4 md:grid-cols-[1.4fr_1fr]">
          <div className="rounded-2xl border border-border/60 glass-card p-6">
            <div className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Strongest hook</div>
            <blockquote
              className="mt-3 border-l-2 pl-4 text-2xl font-medium leading-snug text-foreground"
              style={{ borderColor: "oklch(0.78 0.19 125)" }}
            >
              “{hook.hookLine}”
            </blockquote>
            <p className="mt-4 text-sm text-muted-foreground">{hook.reason}</p>
          </div>
          <div className="rounded-2xl border border-border/60 glass-card p-6">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.25em] text-primary">
              <Zap className="h-3.5 w-3.5" /> Why it holds attention
            </div>
            <ul className="mt-4 space-y-3 text-sm">
              <Reason value={Math.round(hook.hookScore)} label="Hook strength" color="oklch(0.78 0.19 125)" />
              <Reason value={Math.round(hook.replayPotential)} label="Replay potential" color="oklch(0.69 0.18 145)" />
              <Reason
                value={Math.round(((safeEnd - safeStart) / Math.max(duration, 1)) * 100)}
                label="Share of track"
                color="oklch(0.55 0.24 295)"
              />
            </ul>
          </div>
        </section>
      </main>

      <style>{`
        @keyframes hook-pulse {
          0% { transform: translate(-50%, -50%) scale(0.6); opacity: 0.9; }
          100% { transform: translate(-50%, -50%) scale(1.6); opacity: 0; }
        }
        @keyframes btn-ring {
          0% { box-shadow: 0 0 0 0 oklch(0.78 0.19 125 / 0.55); }
          100% { box-shadow: 0 0 0 18px oklch(0.78 0.19 125 / 0); }
        }
      `}</style>
    </div>
  );
}

function Stat({
  label,
  value,
  suffix,
  accent,
}: {
  label: string;
  value: string;
  suffix?: string;
  accent: "primary" | "highlight" | "muted";
}) {
  const color =
    accent === "primary"
      ? "oklch(0.69 0.18 145)"
      : accent === "highlight"
        ? "oklch(0.78 0.19 125)"
        : undefined;
  return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-4">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="text-2xl font-semibold tracking-tight" style={color ? { color } : undefined}>
          {value}
        </span>
        {suffix && <span className="text-xs text-muted-foreground">{suffix}</span>}
      </div>
    </div>
  );
}

function Reason({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <li>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono">{value}%</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border/60">
        <span
          className="block h-full rounded-full"
          style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }}
        />
      </div>
    </li>
  );
}

function formatTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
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
  const x = Math.sin((i + 1) * 12.9898 + (seed % 1000) * 0.017) * 43758.5453;
  return Math.abs(x - Math.floor(x));
}
