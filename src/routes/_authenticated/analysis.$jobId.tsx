import { createFileRoute, Link, useParams, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Loader2, CheckCircle2, AlertCircle, RotateCcw } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { supabase } from "@/integrations/supabase/client";
import { retryAnalysisJob } from "@/lib/tracks.functions";
import { getTrackAudioUrl, runAnalysisJob } from "@/lib/analysis.functions";
import { recoverSession, sessionLost } from "@/lib/session-guard";
import { processAudio } from "@/lib/audio-processor";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/analysis/$jobId")({
  head: () => ({
    meta: [
      { title: "Analysis in progress — UNMUTE" },
      { name: "description", content: "Live progress of your track's six-stage intelligence analysis." },
      { property: "og:title", content: "Analysis in progress — UNMUTE" },
      { property: "og:description", content: "Live progress of your track's six-stage intelligence analysis." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnalysisPage,
});

const STAGES = [
  "Intake",
  "Preprocessing",
  "Signal analysis",
   "Signal interpretation",
   "Report checks",
   "Report ready",
];

type Job = {
  id: string;
  track_id: string;
  status: string;
  progress: number;
  current_stage: number;
  current_stage_name: string | null;
  error_message: string | null;
};

function AnalysisPage() {
  const navigate = useNavigate();
  const { jobId } = useParams({ from: "/_authenticated/analysis/$jobId" });
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("analysis_jobs")
      .select("id, track_id, status, progress, current_stage, current_stage_name, error_message")
      .eq("id", jobId)
      .maybeSingle();
    if (error) setError(error.message);
    else if (!data) setError("Analysis not found.");
    else setJob(data as Job);
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Polling fallback so progress advances even if realtime drops.
  useEffect(() => {
    if (job?.status === "completed" || job?.status === "failed") return;
    const t = setInterval(() => void load(), 2500);
    return () => clearInterval(t);
  }, [job?.status, load]);

  useEffect(() => {
    const channel = supabase
      .channel(`analysis_job_${jobId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "analysis_jobs", filter: `id=eq.${jobId}` },
        (payload) => setJob(payload.new as Job),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [jobId]);

  async function retry() {
    if (!job) return;
    setRetrying(true);
    setError(null);
    try {
      const signed = await getTrackAudioUrl({ data: { trackId: job.track_id } });
      if (!signed.url) throw new Error("Audio is unavailable. Please upload the track again.");
      const audioResponse = await fetch(signed.url);
      if (!audioResponse.ok) throw new Error("Could not load your audio. Please retry.");
      const metrics = await processAudio(await audioResponse.blob());
      await retryAnalysisJob({ data: { jobId } });
      await load();
      const result = await runAnalysisJob({ data: { jobId, metrics } });
      await load();
      if (!result.ok) setError(result.error || "Analysis is unavailable right now. Please retry shortly.");
    } catch (err) {
      if (sessionLost(err)) {
        void recoverSession(navigate);
        return;
      }
      setError(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setRetrying(false);
    }
  }

  const failed = job?.status === "failed";
  const done = job?.status === "completed";
  const progress = job?.progress ?? 0;

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-14">
        <div className="anim-fade-up text-center">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Analysis</div>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
             {done ? "Analysis complete" : failed ? "Analysis interrupted" : "Analyzing your track"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {done
              ? "Your intelligence report is ready."
              : failed
                ? job?.error_message || "Something went wrong during processing."
                : "This page updates live — you can leave and come back."}
          </p>
        </div>

        <div className="mt-10 rounded-2xl border border-border bg-card/60 p-8">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">
              {job?.current_stage_name || STAGES[Math.max(0, (job?.current_stage ?? 1) - 1)]}
            </span>
            <span className="tabular-nums text-muted-foreground">{progress}%</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full transition-all duration-700 ${failed ? "bg-destructive" : "bg-primary"}`}
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>

          <ol className="mt-8 space-y-3">
            {STAGES.map((stage, i) => {
              const index = i + 1;
              const current = (job?.current_stage ?? 1) === index && !done;
              const complete = done || (job?.current_stage ?? 1) > index;
              return (
                <li key={stage} className="flex items-center gap-3 text-sm">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ring-1 ${
                      complete
                        ? "bg-primary/15 text-primary ring-primary/30"
                        : current
                          ? "bg-accent text-foreground ring-border"
                          : "bg-muted/40 text-muted-foreground ring-border"
                    }`}
                  >
                    {complete ? <CheckCircle2 className="h-3.5 w-3.5" /> : current ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : index}
                  </span>
                  <span className={complete || current ? "text-foreground" : "text-muted-foreground"}>{stage}</span>
                </li>
              );
            })}
          </ol>
        </div>

        {error && (
          <div className="mt-6 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-8 flex items-center justify-center gap-3">
          {failed && (
            <Button
              onClick={() => void retry()}
              disabled={retrying}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
            >
              <RotateCcw className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`} /> Retry analysis
            </Button>
          )}
          {done && (
            <Link
              to="/insights"
              search={{ phase: "processing", job: jobId }}
              className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
            >
              View insights
            </Link>
          )}
          <Link
            to="/dashboard"
            className="rounded-md border border-border px-5 py-2.5 text-sm text-muted-foreground transition hover:text-foreground"
          >
            Back to library
          </Link>
        </div>
      </main>
    </div>
  );
}
