import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

type Search = { name?: string; genre?: string; mood?: string };

export const Route = createFileRoute("/analyzing")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    name: typeof s.name === "string" ? s.name : undefined,
    genre: typeof s.genre === "string" ? s.genre : undefined,
    mood: typeof s.mood === "string" ? s.mood : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Analyzing — UNMUTE" },
      { name: "description", content: "AI is listening to your track." },
    ],
  }),
  component: Analyzing,
});

const STEPS = [
  "Reading waveform",
  "Detecting tempo",
  "Mapping emotional tone",
  "Identifying hook",
  "Matching audience",
  "Evaluating platform fit",
];

function Analyzing() {
  const { name } = Route.useSearch();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const t = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) return 100;
        return Math.min(100, p + 1.4);
      });
    }, 80);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setStep(Math.min(STEPS.length - 1, Math.floor((progress / 100) * STEPS.length)));
    if (progress >= 100) {
      const t = setTimeout(() => navigate({ to: "/insights" }), 700);
      return () => clearTimeout(t);
    }
  }, [progress, navigate]);

  const eta = Math.max(1, Math.ceil(((100 - progress) / 100) * 8));

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="anim-fade-up">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            Live analysis
          </div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">
            {name ?? "Your track"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            UNMUTE is listening · est. {eta}s remaining
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-5">
          {/* Waveform */}
          <div className="glass-card rounded-2xl p-6 lg:col-span-3">
            <div className="mb-4 flex items-center justify-between text-xs text-muted-foreground">
              <span>00:00</span>
              <span>03:24</span>
            </div>
            <div className="flex h-56 items-center justify-center gap-[3px]">
              {Array.from({ length: 96 }).map((_, i) => {
                const reached = i / 96 < progress / 100;
                const h = 18 + Math.abs(Math.sin(i / 2.4) + Math.cos(i / 5)) * 80;
                return (
                  <div
                    key={i}
                    className={`w-1 rounded-full transition-colors ${
                      reached ? "bg-primary" : "bg-muted-foreground/25"
                    }`}
                    style={{ height: `${Math.min(100, h)}%` }}
                  />
                );
              })}
            </div>
            <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-[width] duration-100"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between font-mono text-xs">
              <span className="text-muted-foreground">{Math.floor(progress)}%</span>
              <span className="text-primary">analyzing…</span>
            </div>
          </div>

          {/* Progress panel */}
          <div className="glass-card rounded-2xl p-6 lg:col-span-2">
            <div className="text-sm font-semibold">AI Pipeline</div>
            <ul className="mt-4 space-y-3">
              {STEPS.map((s, i) => {
                const done = i < step;
                const active = i === step;
                return (
                  <li key={s} className="flex items-center gap-3 text-sm">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full ${
                        done
                          ? "bg-primary/15 text-primary"
                          : active
                            ? "bg-insight/15 text-insight"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {done ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : active ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <span className="text-[10px]">{i + 1}</span>
                      )}
                    </span>
                    <span className={done || active ? "text-foreground" : "text-muted-foreground"}>
                      {s}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Live insights */}
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <LiveStat label="Hook potential" value={`${Math.min(86, Math.round(progress * 0.86))}%`} tone="highlight" />
          <LiveStat label="Energy" value={progress > 40 ? "High" : "—"} tone="primary" />
          <LiveStat label="Audience preview" value={progress > 60 ? "18–28 · Urban" : "—"} tone="insight" />
        </div>
      </main>
    </div>
  );
}

function LiveStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "primary" | "insight" | "highlight";
}) {
  const color =
    tone === "primary"
      ? "text-primary"
      : tone === "insight"
        ? "text-insight"
        : "text-highlight";
  return (
    <div className="glass-card rounded-xl p-5">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-2 font-mono text-2xl font-semibold ${color}`}>{value}</div>
    </div>
  );
}
