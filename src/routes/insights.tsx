import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, Users, Target, Wand2, Repeat, ArrowRight, ArrowLeft, TrendingUp } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { FullAnalysis } from "@/lib/analysis-types";
import type { AudioMetrics } from "@/lib/analysis.server";
import { getAnalysisResult, getLatestAnalysis, type StoredAnalysis } from "@/lib/analysis.functions";
import { HookPhase, AudiencePhase, PlatformsPhase, ImprovementsPhase, ConsistencyPhase } from "@/components/RemainingPhases";
import { Button } from "@/components/ui/button";
import { InsightsReview } from "@/components/InsightsReview";
import { PhaseOneDiagnostic } from "@/components/PhaseOneDiagnostic";

type Stored = {
  input: { trackName: string; genre?: string; language?: string; mood?: string; intention?: string };
  result: FullAnalysis;
  audio?: AudioMetrics | null;
  trackId: string | null;
  durationSeconds: number | null;
  report: StoredAnalysis;
};

const PHASES = [
  { key: "processing", label: "Sonic Diagnostic", icon: Sparkles, tone: "insight" as const },
  { key: "hook", label: "Hook Analysis", icon: Repeat, tone: "highlight" as const },
  { key: "audience", label: "Audience", icon: Users, tone: "insight" as const },
  { key: "platforms", label: "Platform Fit", icon: Target, tone: "primary" as const },
  { key: "improvements", label: "Improvements", icon: Wand2, tone: "highlight" as const },
  { key: "consistency", label: "Strategy", icon: TrendingUp, tone: "primary" as const },
];

type PhaseKey = (typeof PHASES)[number]["key"];

type Search = { phase?: PhaseKey; job?: string };

export const Route = createFileRoute("/insights")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const v = s.phase;
    const valid = PHASES.some((p) => p.key === v);
    return {
      phase: valid ? (v as PhaseKey) : "processing",
      job: typeof s.job === "string" ? s.job : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Insights — UNMUTE" },
      { name: "description", content: "Your track's full intelligence report." },
      { property: "og:title", content: "Insights — UNMUTE" },
      { property: "og:description", content: "Your track's full intelligence report." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Insights,
});

function Insights() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [data, setData] = useState<Stored | null>(null);
  const [missing, setMissing] = useState(false);

  const activeIdx = PHASES.findIndex((p) => p.key === (search.phase || "processing"));
  const active = PHASES[activeIdx === -1 ? 0 : activeIdx];

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const jobId = search.job ?? (await getLatestAnalysis())?.jobId;
        if (!jobId) {
          if (active) setMissing(true);
          return;
        }
        const stored = await getAnalysisResult({ data: { jobId } });
        if (!active) return;
        setData({
          input: { trackName: stored.trackTitle, genre: stored.genre ?? undefined },
          result: stored.result,
          audio: stored.audio,
          trackId: stored.trackId,
          durationSeconds: stored.durationSeconds ?? null,
          report: stored,
        });
      } catch {
        if (active) setMissing(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [search.job]);

  function go(key: PhaseKey) {
    navigate({ to: "/insights", search: { phase: key, job: search.job } });
  }

  if (missing) {
    return (
      <div className="min-h-screen">
        <AppHeader />
        <main className="mx-auto max-w-2xl px-6 py-20 text-center">
          <h1 className="text-2xl font-semibold">No analysis yet</h1>
          <p className="mt-2 text-sm text-muted-foreground">
             Upload a track to begin an audio-first analysis.
          </p>
          <Button
            onClick={() => navigate({ to: "/upload" })}
            className="mt-6"
          >
            Go to upload
          </Button>
        </main>
      </div>
    );
  }

  if (!data) return null;
  const { input, result } = data;

  const prev = activeIdx > 0 ? PHASES[activeIdx - 1] : null;
  const next = activeIdx < PHASES.length - 1 ? PHASES[activeIdx + 1] : null;

  return (
    <div className="min-h-screen bg-surface-base">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Analysis · {active.label}</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">
            {input.trackName}, <span className="text-accent-cyan">unmuted</span>
          </h1>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[260px_1fr]">
          {/* Stepper */}
          <aside className="lg:sticky lg:top-20 lg:self-start">
            <ol className="space-y-1 rounded-md border border-surface-border bg-surface-panel p-2">
              {PHASES.map((p, i) => {
                const Icon = p.icon;
                const isActive = i === activeIdx;
                const isDone = i < activeIdx;
                return (
                  <li key={p.key}>
                    <button
                      onClick={() => go(p.key)}
                      className={`group flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition ${active.key === "processing" ? "rounded-sm" : "rounded-xl"} ${
                        isActive
                          ? active.key === "processing" ? "bg-studio-cyan/10 text-studio-white" : "bg-primary/10 text-foreground"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground"
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-sm ring-1 ${isActive ? "bg-accent-cyan/10 ring-accent-cyan/30 text-accent-cyan" : isDone ? "bg-accent-cyan/10 ring-accent-cyan/20 text-accent-cyan" : "bg-surface-border ring-surface-border text-text-muted-steel"}`}}
                      >
                        {isDone ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                          <div className="text-[11px] uppercase text-muted-foreground/80">
                          Phase {i + 1}
                        </div>
                        <div className={isActive ? "font-medium text-text-lcd" : ""}>{p.label}</div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>

          {/* Content */}
           <section className="min-w-0" key={active.key}>
            {active.key === "processing" && <PhaseOneDiagnostic result={result} audio={data.audio} trackId={data.trackId} durationSeconds={data.durationSeconds} />}
            {active.key === "processing" && <InsightsReview data={data.report} onUpdated={(updated) => setData({
              input: { trackName: updated.trackTitle, genre: updated.genre ?? undefined },
              result: updated.result, audio: updated.audio, trackId: updated.trackId,
              durationSeconds: updated.durationSeconds, report: updated,
            })} />}
            {active.key === "hook" && (
              <HookPhase
                result={result}
                trackId={data.trackId}
                trackTitle={input.trackName}
                durationSeconds={data.durationSeconds}
              />
            )}
            {active.key === "audience" && <AudiencePhase result={result} />}
            {active.key === "platforms" && <PlatformsPhase result={result} />}
            {active.key === "improvements" && <ImprovementsPhase result={result} />}
            {active.key === "consistency" && <ConsistencyPhase result={result} />}

            <div className="mt-10 flex items-center justify-between">
              {prev ? (
                <button
                  onClick={() => go(prev.key)}
                  className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm text-foreground/80 hover:bg-accent"
                >
                  <ArrowLeft className="h-4 w-4" /> {prev.label}
                </button>
              ) : (
                <Link to="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
                  ← Back to library
                </Link>
              )}
              {next ? (
                <button
                  onClick={() => go(next.key)}
                   className={`group inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-sm font-semibold ${active.key === "processing" ? "bg-studio-cyan text-studio-canvas hover:bg-studio-cyan/80" : "bg-primary text-primary-foreground hover:bg-primary/90"}`}
                >
                  {next.label}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </button>
              ) : (
                <Link
                  to="/upload"
                  className="group inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Analyze another track
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

