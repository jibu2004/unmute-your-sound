import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Check, Loader2, AlertCircle, Sparkles } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { analyzeTrack } from "@/server/analyze.functions";

type Search = { name?: string };

export const Route = createFileRoute("/analyzing")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    name: typeof s.name === "string" ? s.name : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Analyzing — UNMUTE" },
      { name: "description", content: "AI is reading your lyrics and intention." },
    ],
  }),
  component: Analyzing,
});

const STEPS = [
  "Reading lyrics",
  "Mapping emotional tone",
  "Detecting hook signature",
  "Modeling audience clusters",
  "Scoring platform fit",
  "Composing strategy",
];

const COMMENTARY = [
  "Picking up imagery, parsing emotional cues…",
  "The intent feels intimate — calibrating tone weights.",
  "Hook candidate detected. Cross-checking replay potential…",
  "Mapping listener archetypes against this mood.",
  "Weighing platform compatibility against pacing.",
  "Synthesizing release strategy and growth signals.",
];

function Analyzing() {
  const { name } = Route.useSearch();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [commentaryIdx, setCommentaryIdx] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const raw = sessionStorage.getItem("unmute:input");
    if (!raw) {
      setError("Missing track input. Please upload again.");
      return;
    }
    const input = JSON.parse(raw);

    const tick = setInterval(() => {
      setProgress((p) => (p >= 92 ? 92 : p + 0.9));
    }, 80);

    analyzeTrack({ data: input })
      .then((result) => {
        sessionStorage.setItem("unmute:analysis", JSON.stringify({ input, result }));
        // legacy key for backwards compatibility
        sessionStorage.setItem("unmute:phase1", JSON.stringify({ input, result: result.phase1 }));
        setProgress(100);
        setDone(true);
      })
      .catch((e) => {
        console.error(e);
        setError(e?.message || "Analysis failed");
      })
      .finally(() => clearInterval(tick));

    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    setStep(Math.min(STEPS.length - 1, Math.floor((progress / 100) * STEPS.length)));
  }, [progress]);

  // Rotate AI commentary
  useEffect(() => {
    const id = setInterval(() => setCommentaryIdx((i) => (i + 1) % COMMENTARY.length), 2200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (done) {
      const t = setTimeout(() => navigate({ to: "/insights", search: { phase: "processing" } }), 700);
      return () => clearTimeout(t);
    }
  }, [done, navigate]);

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="anim-fade-up">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Live analysis</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{name ?? "Your track"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            UNMUTE is reading your lyrics, intention, and emotional fingerprint…
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-5">
          <div className="glass-card relative overflow-hidden rounded-2xl p-6 lg:col-span-3">
            {/* Audio-reactive ambient glow */}
            <div
              className="pointer-events-none absolute inset-0 opacity-60 transition-opacity"
              style={{
                background: `radial-gradient(60% 60% at 50% 50%, oklch(0.55 0.24 295 / ${0.05 + (progress / 100) * 0.15}), transparent)`,
              }}
            />
            <div className="relative flex h-56 items-center justify-center gap-[3px]">
              {Array.from({ length: 96 }).map((_, i) => {
                const reached = i / 96 < progress / 100;
                const base = 18 + Math.abs(Math.sin(i / 2.4) + Math.cos(i / 5)) * 80;
                return (
                  <div
                    key={i}
                    className={`w-1 rounded-full transition-all duration-300 ${
                      reached ? "bg-primary" : "bg-muted-foreground/25"
                    } ${reached ? "anim-bar" : ""}`}
                    style={{
                      height: `${Math.min(100, base)}%`,
                      animationDelay: `${i * 18}ms`,
                      animationDuration: `${600 + (i % 7) * 90}ms`,
                    }}
                  />
                );
              })}
            </div>
            <div className="relative mt-6 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-[width] duration-100" style={{ width: `${progress}%` }} />
            </div>
            <div className="relative mt-2 flex justify-between font-mono text-xs">
              <span className="text-muted-foreground">{Math.floor(progress)}%</span>
              <span className="text-primary">{done ? "complete" : "analyzing…"}</span>
            </div>

            {/* Live AI commentary */}
            <div className="relative mt-6 flex items-start gap-3 rounded-xl border border-insight/25 bg-insight/5 p-4">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-insight" />
              <div className="text-sm text-foreground/85 transition-opacity duration-500" key={commentaryIdx}>
                {COMMENTARY[commentaryIdx]}
              </div>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-6 lg:col-span-2">
            <div className="text-sm font-semibold">AI Pipeline</div>
            <ul className="mt-4 space-y-3">
              {STEPS.map((s, i) => {
                const isDone = i < step || done;
                const active = i === step && !done;
                return (
                  <li key={s} className="flex items-center gap-3 text-sm">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full ${
                        isDone
                          ? "bg-primary/15 text-primary"
                          : active
                            ? "bg-insight/15 text-insight"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {isDone ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : active ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <span className="text-[10px]">{i + 1}</span>
                      )}
                    </span>
                    <span className={isDone || active ? "text-foreground" : "text-muted-foreground"}>{s}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {error && (
          <div className="mt-6 flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex-1">
              <div className="font-medium">Analysis couldn't complete</div>
              <div className="mt-1 text-destructive/90">{error}</div>
              <button
                onClick={() => navigate({ to: "/upload" })}
                className="mt-3 rounded-md bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground"
              >
                Back to upload
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
