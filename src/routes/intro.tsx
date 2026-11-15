import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Play,
  Pause,
  Sparkles,
  Radio,
  Users,
  Layers,
  TrendingUp,
  CheckCircle2,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { finishIntroduction } from "@/lib/sign-in-flow";

export const Route = createFileRoute("/intro")({
  head: () => ({
    meta: [
      { title: "How UNMUTE listens — UNMUTE" },
      {
        name: "description",
        content:
          "A cinematic walkthrough of how UNMUTE's AI listens, analyzes, and guides music creators.",
      },
      { property: "og:title", content: "How UNMUTE listens — UNMUTE" },
      { property: "og:description", content: "A cinematic walkthrough of how UNMUTE listens, analyzes, and guides music creators." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { mode?: "demo" } =>
    s.mode === "demo" ? { mode: "demo" } : {},
  component: IntroExperience,
});

type Scene = {
  id: string;
  eyebrow: string;
  title: string;
  copy: string;
  micro: string;
  Visual: React.FC<{ active: boolean }>;
};

function IntroExperience() {
  const navigate = useNavigate();
  const isDemo = Route.useSearch().mode === "demo";
  const [index, setIndex] = useState(0);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const scenes: Scene[] = useMemo(
    () => [
      {
        id: "enter",
        eyebrow: "01 · Signal in",
        title: "Audio enters the system",
        copy: "A track is more than sound. UNMUTE treats every upload as a pattern waiting to be read — frequency, rhythm, intention.",
        micro: "Every track carries a pattern.",
        Visual: SceneEnter,
      },
      {
        id: "awaken",
        eyebrow: "02 · Listening",
        title: "The AI awakens",
        copy: "Layered models scan the waveform in parallel — separating melody, tone, and lyrical signal into analytical layers.",
        micro: "UNMUTE begins listening.",
        Visual: SceneAwaken,
      },
      {
        id: "hook",
        eyebrow: "03 · Attention",
        title: "Hook analysis",
        copy: "The moments that hold listeners are isolated and scored. Replay value becomes measurable, not guessed.",
        micro: "Moments that hold attention are identified.",
        Visual: SceneHook,
      },
      {
        id: "audience",
        eyebrow: "04 · Audience",
        title: "Audience match",
        copy: "Listener archetypes emerge as clusters — connected by mood, tempo, and lyrical theme.",
        micro: "Audience patterns begin to emerge.",
        Visual: SceneAudience,
      },
      {
        id: "platform",
        eyebrow: "05 · Distribution",
        title: "Platform fit",
        copy: "Compatibility scores reveal where the track is built to perform — and where it needs adaptation.",
        micro: "The system evaluates where the track performs best.",
        Visual: ScenePlatform,
      },
      {
        id: "growth",
        eyebrow: "06 · Strategy",
        title: "Growth & strategy",
        copy: "A release rhythm forms — consistency, momentum, and the next move, mapped as a roadmap.",
        micro: "UNMUTE guides growth, consistency, and release strategy.",
        Visual: SceneGrowth,
      },
      {
        id: "resolve",
        eyebrow: "07 · Resolution",
        title: "Your music already speaks",
        copy: "All layers reconnect. The waveform stabilizes. UNMUTE helps you understand how the world hears it.",
        micro: "Ready when you are.",
        Visual: SceneResolve,
      },
    ],
    [],
  );

  const total = scenes.length;
  const isLast = index === total - 1;
  const scene = scenes[index];

  async function leave() {
    if (finishing) return;
    if (isDemo) {
      navigate({ to: "/demo", replace: true });
      return;
    }
    setFinishing(true);
    setFinishError(null);
    try {
      await finishIntroduction();
      navigate({ to: "/upload", replace: true });
    } catch (error) {
      setFinishError(error instanceof Error ? error.message : "Could not continue. Please try again.");
      setFinishing(false);
    }
  }

  function next() {
    if (isLast) void leave();
    else setIndex((i) => Math.min(i + 1, total - 1));
  }
  function prev() {
    setIndex((i) => Math.max(i - 1, 0));
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight" || e.key === "Enter") next();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "Escape") void leave();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, isLast]);

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-screen flex-col overflow-hidden bg-background"
    >
      <AmbientField />

      {/* Top bar */}
      <header className="relative z-20 mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-6">
        <Logo />
        <button
          onClick={() => void leave()}
          disabled={finishing}
          className="text-xs uppercase tracking-[0.06em] text-muted-foreground hover:text-foreground"
        >
          Skip intro
        </button>
      </header>

      {/* Stage */}
      <main id="main" tabIndex={-1} className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-10 px-6 pb-10 lg:grid-cols-[1.1fr_1fr]">
        {/* Visual stage */}
        <section className="relative order-2 flex min-h-[420px] items-center justify-center lg:order-1">
          <div className="relative h-full w-full overflow-hidden rounded-2xl border border-border/60 glass-card">
            {scenes.map((s, i) => (
              <div
                key={s.id}
                className="absolute inset-0 transition-opacity duration-700 ease-out"
                style={{
                  opacity: i === index ? 1 : 0,
                  pointerEvents: i === index ? "auto" : "none",
                }}
              >
                <s.Visual active={i === index} />
              </div>
            ))}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between px-5 py-4 text-xs uppercase tracking-[0.06em] text-muted-foreground">
              <span>{scene.micro}</span>
              <span className="font-mono">
                {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
              </span>
            </div>
          </div>
        </section>

        {/* Narrative */}
        <section className="order-1 flex flex-col justify-center lg:order-2">
          <div key={scene.id} className="anim-fade-up">
            <div className="text-xs uppercase tracking-[0.06em] text-primary">{scene.eyebrow}</div>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight md:text-5xl">{scene.title}</h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground">
              {scene.copy}
            </p>
          </div>

          {/* Progress rail */}
          <div className="mt-10 flex items-center gap-2">
            {scenes.map((s, i) => (
              <button
                key={s.id}
                onClick={() => setIndex(i)}
                aria-label={`Go to scene ${i + 1}`}
                className="group relative h-1.5 flex-1 overflow-hidden rounded-full bg-border/60"
              >
                <span
                  className={`absolute inset-y-0 left-0 rounded-full transition-all duration-500 ${
                    i < index
                      ? "w-full bg-primary/70"
                      : i === index
                        ? "w-full bg-gradient-to-r from-primary via-insight to-highlight"
                        : "w-0 bg-primary"
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="mt-8 flex items-center gap-3">
            <button
              onClick={prev}
              disabled={index === 0}
              className="rounded-md border border-border bg-card px-4 py-2 text-sm text-muted-foreground transition hover:text-foreground disabled:opacity-40"
            >
              Back
            </button>
            <button
              onClick={next}
              disabled={finishing}
              className="group inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90"
            >
              {isLast ? "Upload your first track" : "Continue"}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <span className="ml-2 hidden text-xs text-muted-foreground md:inline">
              ← → to navigate · Esc to skip
            </span>
          </div>
          {finishError && <p role="alert" className="mt-4 text-sm text-destructive">{finishError}</p>}
        </section>
      </main>
    </div>
  );
}

/* ───────────────────────── Ambient background ───────────────────────── */

function AmbientField() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            "linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
    </div>
  );
}

/* ───────────────────────── Scene 1 — Audio enters ───────────────────────── */

function SceneEnter({ active }: { active: boolean }) {
  const bars = 56;
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-primary/[0.04] to-transparent" />
      {/* Concentric ripples */}
      {active &&
        [0, 1, 2].map((i) => (
          <span
            key={i}
            className="absolute h-40 w-40 rounded-full border border-primary/40"
            style={{
              animation: `ripple-out 3.2s ease-out ${i * 1}s infinite`,
              opacity: 0,
            }}
          />
        ))}
      {/* Center waveform */}
      <div className="relative flex h-40 items-end gap-[3px]">
        {Array.from({ length: bars }).map((_, i) => {
          const center = (bars - 1) / 2;
          const distance = Math.abs(i - center) / center;
          const base = 16 + (1 - distance) * 90;
          return (
            <span
              key={i}
              className="w-[3px] rounded-full bg-gradient-to-t from-primary/30 via-primary to-primary/80"
              style={{
                height: `${base}px`,
                animation: active
                  ? `enter-bar 1.6s ease-in-out ${i * 0.025}s infinite alternate`
                  : undefined,
                opacity: 0.85,
              }}
            />
          );
        })}
      </div>
      <div className="absolute bottom-16 flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs uppercase tracking-[0.06em] text-primary">
        <Sparkles className="h-3.5 w-3.5" /> Drop zone
      </div>
      <style>{`
        @keyframes enter-bar { 0% { transform: scaleY(0.4) } 100% { transform: scaleY(1.05) } }
        @keyframes ripple-out {
          0% { transform: scale(0.4); opacity: 0.6; }
          100% { transform: scale(2.6); opacity: 0; }
        }
      `}</style>
    </div>
  );
}

/* ───────────────────────── Scene 2 — AI awakens ───────────────────────── */

function SceneAwaken({ active }: { active: boolean }) {
  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* analytic grid */}
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            "linear-gradient(to right, color-mix(in srgb, var(--studio-steel) 25%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--studio-steel) 15%, transparent) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />
      {/* scan line */}
      {active && (
        <span
          aria-hidden
          className="absolute left-0 top-0 h-full w-[2px] bg-gradient-to-b from-transparent via-insight to-transparent"
          style={{ animation: "scan-x 3.2s linear infinite" }}
        />
      )}
      {/* layered waveforms */}
      <div className="absolute inset-0 flex flex-col justify-center gap-6 px-10">
        {[
          { color: "var(--studio-cyan)", delay: 0 },
          { color: "var(--studio-steel)", delay: 0.2 },
          { color: "var(--studio-amber)", delay: 0.4 },
        ].map((row, ri) => (
          <div key={ri} className="flex h-12 items-end gap-[2px]">
            {Array.from({ length: 80 }).map((_, i) => {
              const h = 8 + Math.abs(Math.sin(i * 0.35 + ri)) * 42;
              return (
                <span
                  key={i}
                  className="w-[2px] rounded-full"
                  style={{
                    height: `${h}px`,
                    background: row.color,
                    opacity: 0.85,
                    animation: active
                      ? `awaken-bar 1.4s ease-in-out ${row.delay + i * 0.015}s infinite alternate`
                      : undefined,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      {/* nodes */}
      {[
        { top: "18%", left: "12%" },
        { top: "70%", left: "22%" },
        { top: "30%", left: "82%" },
        { top: "78%", left: "76%" },
      ].map((p, i) => (
        <span
          key={i}
          className="absolute h-2.5 w-2.5 rounded-full bg-insight ring-4 ring-insight/20"
          style={{
            ...p,
            animation: active ? `node-pulse 2.2s ease-in-out ${i * 0.3}s infinite` : undefined,
          }}
        />
      ))}
      <div className="absolute left-5 top-5 flex items-center gap-2 rounded-full border border-insight/30 bg-insight/10 px-3 py-1 text-xs uppercase tracking-[0.06em] text-insight-foreground">
        <Radio className="h-3.5 w-3.5" /> Listening
      </div>
      <style>{`
        @keyframes awaken-bar { 0% { transform: scaleY(0.35) } 100% { transform: scaleY(1) } }
        @keyframes scan-x { 0% { transform: translateX(0) } 100% { transform: translateX(100vw) } }
        @keyframes node-pulse {
          0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 color-mix(in srgb, var(--studio-steel) 40%, transparent); }
          50% { transform: scale(1.35); box-shadow: 0 0 0 10px color-mix(in srgb, var(--studio-steel) 0%, transparent); }
        }
      `}</style>
    </div>
  );
}

/* ───────────────────────── Scene 3 — Hook analysis ───────────────────────── */

function SceneHook({ active }: { active: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [head, setHead] = useState(0.42);

  useEffect(() => {
    if (!playing || !active) return;
    const id = setInterval(() => {
      setHead((h) => {
        const next = h + 0.004;
        if (next > 0.78) return 0.34;
        return next;
      });
    }, 40);
    return () => clearInterval(id);
  }, [playing, active]);

  const bars = 84;
  const hookStart = 0.42;
  const hookEnd = 0.62;

  return (
    <div className="relative flex h-full w-full flex-col justify-center px-8">
      <div className="text-xs uppercase tracking-[0.06em] text-highlight">Hook detected</div>
      <div className="relative mt-4 flex h-44 items-end gap-[3px]">
        {Array.from({ length: bars }).map((_, i) => {
          const t = i / bars;
          const inHook = t >= hookStart && t <= hookEnd;
          const h = 12 + Math.abs(Math.sin(i * 0.4)) * (inHook ? 110 : 70);
          return (
            <span
              key={i}
              className="w-[3px] rounded-full transition-colors"
              style={{
                height: `${h}px`,
                background: inHook ? "var(--studio-amber)" : "color-mix(in srgb, var(--studio-white) 25%, transparent)",
                boxShadow: inHook ? "0 0 12px color-mix(in srgb, var(--studio-amber) 60%, transparent)" : "none",
                animation: active && inHook ? `hook-pulse 1s ease-in-out ${i * 0.02}s infinite alternate` : undefined,
              }}
            />
          );
        })}
        {/* playhead */}
        <span
          className="absolute top-0 h-full w-[2px] bg-accent-cyan"
          style={{ left: `${head * 100}%`, transition: "left 0.04s linear" }}
        />
        {/* hook range overlay */}
        <span
          className="pointer-events-none absolute inset-y-0 rounded-md border border-highlight/40 bg-highlight/[0.06]"
          style={{ left: `${hookStart * 100}%`, width: `${(hookEnd - hookStart) * 100}%` }}
        />
      </div>

      <div className="mt-6 flex items-center gap-3">
        <button
          onClick={() => setPlaying((p) => !p)}
          className="inline-flex items-center gap-2 rounded-full border border-highlight/40 bg-highlight/10 px-4 py-1.5 text-xs font-medium text-highlight-foreground hover:bg-highlight/20"
          style={{ color: "var(--studio-amber)" }}
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? "Pause hook" : "Play hook"}
        </button>
        <div className="font-mono text-xs text-muted-foreground">
          0:{Math.floor(head * 180).toString().padStart(2, "0")} · replay-score 92
        </div>
      </div>

      <style>{`
        @keyframes hook-pulse { 0% { transform: scaleY(0.85) } 100% { transform: scaleY(1.08) } }
      `}</style>
    </div>
  );
}

/* ───────────────────────── Scene 4 — Audience ───────────────────────── */

function SceneAudience({ active }: { active: boolean }) {
  const clusters = [
    { label: "Late-night listeners", size: 90, top: "22%", left: "20%", count: 12 },
    { label: "Lo-fi study", size: 70, top: "62%", left: "32%", count: 9 },
    { label: "Indie discovery", size: 110, top: "38%", left: "60%", count: 16 },
  ];

  return (
    <div className="relative h-full w-full">
      {/* connection web */}
      <svg className="absolute inset-0 h-full w-full" aria-hidden>
        <line x1="28%" y1="32%" x2="64%" y2="48%" stroke="color-mix(in srgb, var(--studio-cyan) 35%, transparent)" strokeDasharray="4 6" />
        <line x1="38%" y1="68%" x2="64%" y2="48%" stroke="color-mix(in srgb, var(--studio-steel) 35%, transparent)" strokeDasharray="4 6" />
        <line x1="28%" y1="32%" x2="38%" y2="68%" stroke="color-mix(in srgb, var(--studio-white) 12%, transparent)" strokeDasharray="2 6" />
      </svg>

      {clusters.map((c, idx) => (
        <div
          key={c.label}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ top: c.top, left: c.left }}
        >
          <div
            className="relative flex items-center justify-center rounded-full border border-primary/30 bg-primary/[0.08]"
            style={{
              width: c.size,
              height: c.size,
              animation: active ? `cluster-float 6s ease-in-out ${idx * 0.4}s infinite alternate` : undefined,
            }}
          >
            {/* micro dots */}
            {Array.from({ length: c.count }).map((_, i) => {
              const angle = (i / c.count) * Math.PI * 2;
              const r = c.size / 2 - 8;
              return (
                <span
                  key={i}
                  className="absolute h-1.5 w-1.5 rounded-full bg-primary"
                  style={{
                    transform: `translate(${Math.cos(angle) * r}px, ${Math.sin(angle) * r}px)`,
                    opacity: 0.85,
                  }}
                />
              );
            })}
            <Users className="h-5 w-5 text-primary" />
          </div>
          <div className="mt-3 text-center text-xs uppercase tracking-[0.06em] text-muted-foreground">
            {c.label}
          </div>
        </div>
      ))}

      <style>{`
        @keyframes cluster-float {
          0% { transform: translate(0,0) scale(1); }
          100% { transform: translate(6px, -8px) scale(1.04); }
        }
      `}</style>
    </div>
  );
}

/* ───────────────────────── Scene 5 — Platform fit ───────────────────────── */

function ScenePlatform({ active }: { active: boolean }) {
  const items = [
    { name: "Spotify", score: 86, tag: "Discover Weekly fit" },
    { name: "TikTok / Reels", score: 73, tag: "Hook-first edits" },
    { name: "YouTube", score: 64, tag: "Long-form audience" },
  ];
  return (
    <div className="grid h-full grid-cols-1 gap-4 px-8 py-10">
      {items.map((p, i) => (
        <div
          key={p.name}
          className="flex items-center gap-4 rounded-xl border border-border/60 bg-card/70 p-4"
          style={{
            animation: active ? `card-in 0.7s ease-out ${i * 0.15}s both` : undefined,
          }}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/30">
            <Layers className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between">
              <div className="text-sm font-semibold">{p.name}</div>
              <div className="font-mono text-xs text-muted-foreground">{p.score}/100</div>
            </div>
            <div className="text-xs uppercase tracking-[0.06em] text-muted-foreground">{p.tag}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border/60">
              <span
                className="block h-full rounded-full bg-gradient-to-r from-primary via-insight to-highlight"
                style={{
                  width: active ? `${p.score}%` : "0%",
                  transition: `width 1.1s cubic-bezier(.2,.8,.2,1) ${0.2 + i * 0.15}s`,
                }}
              />
            </div>
          </div>
        </div>
      ))}
      <style>{`
        @keyframes card-in { from { opacity: 0; transform: translateY(12px) } to { opacity: 1; transform: translateY(0) } }
      `}</style>
    </div>
  );
}

/* ───────────────────────── Scene 6 — Growth ───────────────────────── */

function SceneGrowth({ active }: { active: boolean }) {
  const points = [
    { x: 6, y: 78, label: "Week 1" },
    { x: 26, y: 64, label: "Release" },
    { x: 48, y: 50, label: "Hook edit" },
    { x: 70, y: 30, label: "Cluster reach" },
    { x: 92, y: 14, label: "Momentum" },
  ];
  const path =
    `M ${points[0].x} ${points[0].y} ` +
    points
      .slice(1)
      .map((p, i) => {
        const prev = points[i];
        const cx = (prev.x + p.x) / 2;
        return `C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
      })
      .join(" ");

  return (
    <div className="relative h-full w-full px-8 py-10">
      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.06em] text-primary">
        <TrendingUp className="h-3.5 w-3.5" /> Release rhythm
      </div>
      <div className="relative mt-4 h-56 w-full">
        <svg viewBox="0 0 100 90" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <defs>
            <linearGradient id="growth-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--studio-cyan)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--studio-cyan)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* grid */}
          {[20, 40, 60, 80].map((y) => (
            <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="oklch(1 0 0 / 0.06)" />
          ))}
          {/* area */}
          <path
            d={`${path} L 92 90 L 6 90 Z`}
            fill="url(#growth-fill)"
            style={{
              opacity: active ? 1 : 0,
              transition: "opacity 1s ease-out 0.3s",
            }}
          />
          {/* line */}
          <path
            d={path}
            fill="none"
            stroke="var(--studio-cyan)"
            strokeWidth="0.8"
            strokeLinecap="round"
            style={{
              strokeDasharray: 220,
              strokeDashoffset: active ? 0 : 220,
              transition: "stroke-dashoffset 1.6s ease-out",
            }}
          />
          {points.map((p, i) => (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r="1.2"
              fill="var(--studio-amber)"
              style={{
                opacity: active ? 1 : 0,
                transition: `opacity 0.4s ease-out ${0.4 + i * 0.2}s`,
              }}
            />
          ))}
        </svg>
        {points.map((p, i) => (
          <div
            key={i}
            className="absolute -translate-x-1/2 text-xs uppercase tracking-[0.06em] text-muted-foreground"
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              transform: `translate(-50%, -160%)`,
              opacity: active ? 1 : 0,
              transition: `opacity 0.5s ease ${0.6 + i * 0.15}s`,
            }}
          >
            {p.label}
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
        {[
          { k: "Cadence", v: "Every 3 weeks" },
          { k: "Focus", v: "Hook-led edits" },
          { k: "Channel", v: "Reels → Spotify" },
        ].map((s) => (
          <div key={s.k} className="rounded-lg border border-border/60 bg-card/60 p-3">
            <div className="uppercase tracking-[0.06em] text-muted-foreground">{s.k}</div>
            <div className="mt-1 text-sm text-foreground">{s.v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── Scene 7 — Resolution ───────────────────────── */

function SceneResolve({ active }: { active: boolean }) {
  const bars = 72;
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center px-8">
      <div className="relative flex h-32 items-center gap-[3px]">
        {Array.from({ length: bars }).map((_, i) => {
          const t = i / bars;
          // converging shape
          const h = 14 + Math.sin(t * Math.PI) * 70;
          const color =
            t < 0.33
              ? "var(--studio-cyan)"
              : t < 0.66
                ? "var(--studio-steel)"
                : "var(--studio-amber)";
          return (
            <span
              key={i}
              className="w-[3px] rounded-full"
              style={{
                height: `${h}px`,
                background: color,
                opacity: 0.9,
                animation: active ? `settle 2.4s ease-in-out ${i * 0.015}s infinite alternate` : undefined,
              }}
            />
          );
        })}
      </div>
      <div className="mt-10 flex items-center gap-2 text-xs uppercase tracking-[0.06em] text-primary">
        <CheckCircle2 className="h-3.5 w-3.5" /> System ready
      </div>
      <div className="mt-3 max-w-md text-center text-base text-foreground/80">
        Your music already speaks. UNMUTE helps you understand how the world hears it.
      </div>
      <style>{`
        @keyframes settle {
          0% { transform: scaleY(0.6); opacity: 0.6 }
          100% { transform: scaleY(1); opacity: 1 }
        }
      `}</style>
    </div>
  );
}
