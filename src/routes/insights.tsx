import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, Users, Target, Wand2, Repeat, ArrowRight, ArrowLeft, TrendingUp } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { FullAnalysis } from "@/lib/analysis-types";
import type { AudioMetrics } from "@/lib/analysis.server";
import { getAnalysisResult, getLatestAnalysis, getTrackAudioUrl, runAnalysisJob, type StoredAnalysis } from "@/lib/analysis.functions";
import { retryAnalysisJob } from "@/lib/tracks.functions";
import { recoverSession, sessionLost } from "@/lib/session-guard";
import { processAudio } from "@/lib/audio-processor";
import { RotateCw } from "lucide-react";
import { HookPhase, AudiencePhase, PlatformsPhase, ImprovementsPhase, ConsistencyPhase } from "@/components/RemainingPhases";
import { Button } from "@/components/ui/button";
import { InsightsReview } from "@/components/InsightsReview";
import { StudioMentor } from "@/components/StudioMentor";
import { GuitarArrangerButton } from "@/components/SoloArchitect";
import type { MentorPhase } from "@/lib/studio-mentor";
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
  const [rerun, setRerun] = useState<string | null>(null);

  async function rerunAnalysis() {
    if (!data?.trackId || rerun) return;
    try {
      setRerun("Measuring audio…");
      const signed = await getTrackAudioUrl({ data: { trackId: data.trackId } });
      if (!signed.url) throw new Error("Audio is unavailable. Please upload the track again.");
      const res = await fetch(signed.url);
      if (!res.ok) throw new Error("Could not load your audio. Please retry.");
      const declared = data.audio?.vocalPresence?.startsWith("Vocal") ? "Vocal" : data.audio?.vocalPresence?.startsWith("Instrumental") ? "Instrumental" : null;
      const metrics = await processAudio(await res.blob(), { vocalPresence: declared });
      const jobId = data.report.jobId;
      await retryAnalysisJob({ data: { jobId } });
      void runAnalysisJob({ data: { jobId, metrics } }).catch(() => undefined);
      navigate({ to: "/analysis/$jobId", params: { jobId } });
    } catch (err) {
      setRerun(null);
      alert(err instanceof Error ? err.message : "Re-run failed.");
    }
  }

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
      } catch (err) {
        if (!active) return;
        if (sessionLost(err)) void recoverSession(navigate);
        else setMissing(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [search.job]);

  useEffect(() => { const h = (e: Event) => go((e as CustomEvent).detail.phase); window.addEventListener("unmute:go-phase", h); return () => window.removeEventListener("unmute:go-phase", h); });
  function go(key: PhaseKey) {
    navigate({ to: "/insights", search: { phase: key, job: search.job } });
  }

  if (missing) {
    return (
      <div className="min-h-screen">
        <AppHeader />
        <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-6 py-20 text-center">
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
      <main id="main" tabIndex={-1} className="mx-auto max-w-7xl px-6 py-10">
        <div>
          <div className="text-xs uppercase tracking-[0.06em] text-muted-foreground">Analysis · {active.label}</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">
            {input.trackName}, <span className="text-accent-cyan">unmuted</span>
          </h1>
          <Button type="button" variant="outline" onClick={rerunAnalysis} disabled={!!rerun || !data.trackId} className="mt-4 border-surface-border text-text-lcd">
            <RotateCw className={`h-4 w-4 ${rerun ? "animate-spin" : ""}`} /> {rerun ?? "Re-run analysis"}
          </Button>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Stepper */}
          <aside className="sticky top-14 z-30 -mx-6 bg-surface-base/95 px-6 py-2 backdrop-blur lg:top-20 lg:mx-0 lg:self-start lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <ol className="grid grid-cols-6 gap-1 rounded-sm border border-surface-border bg-surface-panel p-1 sm:p-2 lg:block lg:space-y-1">
              {PHASES.map((p, i) => {
                const Icon = p.icon;
                const isActive = i === activeIdx;
                const isDone = i < activeIdx;
                return (
                  <li key={p.key}>
                    <Button type="button" variant="ghost" aria-label={`Phase ${i + 1} ${p.label}`} aria-current={isActive ? "step" : undefined}
                      onClick={() => go(p.key)}
                       className={`group h-full min-w-0 w-full flex-col justify-start gap-1 rounded-sm px-1 py-2 text-center text-xs sm:flex-row sm:gap-2 lg:px-3 lg:py-2.5 lg:text-left lg:text-sm ${isActive ? "bg-accent-cyan/10 text-text-lcd" : "text-text-muted-steel hover:bg-surface-border hover:text-text-lcd"}`}
                    >
                      <span
                         className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-sm ring-1 ${isActive ? "bg-accent-cyan/10 ring-accent-cyan/30 text-accent-cyan" : isDone ? "bg-accent-cyan/10 ring-accent-cyan/20 text-accent-cyan" : "bg-surface-border ring-surface-border text-text-muted-steel"}`}
                      >
                        {isDone ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                          <div className="hidden text-xs uppercase text-muted-foreground/80 lg:block">
                          Phase {i + 1}
                        </div>
                        <div className={`hidden truncate sm:block ${isActive ? "font-medium text-text-lcd" : ""}`}>{p.label}</div>
                      </div>
                    </Button>
                  </li>
                );
              })}
            </ol>
          </aside>

          {/* Content */}
           <StudioMentor phase={active.key as MentorPhase} audio={data.audio ?? null} trackId={data.trackId ?? "local"} />
           <section className="min-w-0 pb-32 xl:pb-0" key={active.key}>
            <div className="mb-4 flex justify-end"><GuitarArrangerButton audio={data.audio ?? null} trackId={data.trackId ?? "local"} /></div>
            {active.key === "processing" && <PhaseOneDiagnostic result={result} audio={data.audio} trackId={data.trackId} durationSeconds={data.durationSeconds} />}
            {active.key === "processing" && <InsightsReview data={data.report} onUpdated={(updated) => setData({
              input: { trackName: updated.trackTitle, genre: updated.genre ?? undefined },
              result: updated.result, audio: updated.audio, trackId: updated.trackId,
              durationSeconds: updated.durationSeconds, report: updated,
            })} />}
            {active.key === "hook" && (
              <HookPhase
                measured={data.audio?.source === "browser-dsp"}
                bpm={data.audio?.bpm ?? null}
                result={result}
                trackId={data.trackId}
                trackTitle={input.trackName}
                durationSeconds={data.durationSeconds}
              />
            )}
            {active.key === "audience" && <AudiencePhase result={result} trackId={data.trackId} />}
            {active.key === "platforms" && <PlatformsPhase result={result} trackId={data.trackId} />}
            {active.key === "improvements" && <ImprovementsPhase result={result} trackId={data.trackId} />}
            {active.key === "consistency" && <ConsistencyPhase result={result} trackId={data.trackId} trackTitle={input.trackName} audio={data.audio ?? null} />}

            <div className="mt-10 flex items-center justify-between">
              {prev ? (
                 <Button variant="outline"
                  onClick={() => go(prev.key)}
                   className="border-surface-border text-text-lcd"
                >
                  <ArrowLeft className="h-4 w-4" /> {prev.label}
                 </Button>
              ) : (
                <Link to="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
                  ← Back to library
                </Link>
              )}
              {next ? (
                 <Button
                  onClick={() => go(next.key)}
                   className="bg-accent-cyan text-surface-base hover:bg-accent-cyan/80"
                >
                  {next.label}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                 </Button>
              ) : (
                <Button asChild>
                  <Link to="/upload">Analyze another track <ArrowRight className="h-4 w-4" /></Link>
                </Button>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

