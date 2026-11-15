import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Sparkles, ArrowLeft, ArrowRight, Zap, AlertCircle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { TrackScrubber, formatTime } from "@/components/TrackScrubber";
import type { FullAnalysis } from "@/lib/analysis-types";
import { getAnalysisResult, getLatestAnalysis, getTrackAudioUrl } from "@/lib/analysis.functions";
import { recoverSession, sessionLost } from "@/lib/session-guard";

export const Route = createFileRoute("/hook")({
  validateSearch: (s: Record<string, unknown>): { job?: string } => ({
    job: typeof s.job === "string" ? s.job : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Hook analysis — UNMUTE" },
      { name: "description", content: "Locate the moments that hold attention." },
      { property: "og:title", content: "Hook analysis — UNMUTE" },
      { property: "og:description", content: "Scrub your track and hear the strongest hook section." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HookPage,
});

function HookPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [analysis, setAnalysis] = useState<FullAnalysis | null>(null);
  const [trackName, setTrackName] = useState<string>("Untitled track");
  const [fallbackDuration, setFallbackDuration] = useState(180);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const jobId = search.job ?? (await getLatestAnalysis())?.jobId;
        if (!jobId) throw new Error("No analysis found yet.");
        const stored = await getAnalysisResult({ data: { jobId } });
        if (!active) return;
        setAnalysis(stored.result);
        setTrackName(stored.trackTitle);
        setFallbackDuration(
          stored.durationSeconds || Math.min(Math.max(stored.result.hook.endSec + 20, 120), 240),
        );
        const signed = await getTrackAudioUrl({ data: { trackId: stored.trackId } });
        if (!active) return;
        if (signed.url) setAudioUrl(signed.url);
        else setLoadError("The audio file for this track is missing from storage.");
      } catch (err) {
        if (!active) return;
        if (sessionLost(err)) void recoverSession(navigate);
        else setLoadError(err instanceof Error ? err.message : "Couldn't load this track's audio.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [search.job]);

  if (!analysis) return <div className="min-h-screen"><AppHeader /><main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-6 py-10"><h1 className="text-2xl text-text-lcd">Hook analysis</h1><p className="mt-3 text-sm text-text-muted-steel">{loading ? "Loading your analysis…" : loadError || "No analysis available yet."}</p>{!loading && <Link to="/upload" className="mt-5 inline-block text-accent-cyan underline">Upload a track</Link>}</main></div>;
  const hook = analysis.hook;

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-6 py-10">
        {loadError && !audioUrl && (
          <div className="mb-6 flex items-start gap-2 rounded-md border border-border/60 bg-card/60 p-3 text-sm text-muted-foreground">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {loadError}{" "}
              <Link to="/upload" className="text-primary underline-offset-4 hover:underline">
                Upload a track
              </Link>{" "}
              to enable playback.
            </span>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 anim-fade-up">
          <div>
            <div className="flex items-center gap-2 text-xs uppercase tracking-[0.06em]" style={{ color: "var(--studio-amber)" }}>
              <Sparkles className="h-3.5 w-3.5" /> Phase · Hook analysis
            </div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">{trackName}</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
               Play the full track and drag the playhead anywhere. The {analysis.source === "signal-only" ? "estimated level segment" : "AI-selected hook"} stays highlighted — jump
              straight to it or loop it.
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
           <Stat label="Release readiness · AI assessment" value={analysis.telemetry?.release_score != null ? `${Math.round(analysis.telemetry.release_score)}` : "--"} suffix={analysis.telemetry?.release_score != null ? "/100" : undefined} accent="primary" />
           <Stat label="Hook potential · AI estimate" value={`${Math.round(hook.hookScore)}`} suffix="/100" accent="highlight" />
          <Stat
            label="Hook window"
            value={`${formatTime(hook.startSec)}–${formatTime(hook.endSec)}`}
            accent="muted"
          />
          <Stat label="Hook length" value={`${Math.max(1, Math.round(hook.endSec - hook.startSec))}s`} accent="muted" />
        </div>

        {/* Player */}
        <section className="relative mt-6 overflow-hidden rounded-2xl border border-border/60 glass-card p-5 md:p-8">
          <TrackScrubber
            audioUrl={audioUrl}
            loading={loading}
            hookStart={hook.startSec}
            hookEnd={hook.endSec}
            fallbackDuration={fallbackDuration}
            seedLabel={trackName + hook.hookLine}
            emptyMessage="No audio loaded for this track yet."
          />
        </section>

        {analysis?.telemetry && <section className="mt-6 grid gap-4 border-y border-border py-5 md:grid-cols-2">
           <div><p className="text-xs uppercase text-accent-amber">{analysis.source === "signal-only" ? "Level segment" : "Arrangement attention"} · {analysis.telemetry.critical_flag.timestamp}</p><h2 className="mt-2 text-lg text-text-lcd">{analysis.telemetry.critical_flag.headline}</h2><p className="mt-2 text-sm text-text-muted-steel">{analysis.telemetry.critical_flag.tactical_action}</p><p className="mt-2 text-xs text-text-muted-steel">{analysis.source === "signal-only" ? "Browser-estimated level segment, not a musical section or detected hook." : "AI-selected section transition, not a measured dip."}</p></div>
          <div><p className="text-xs uppercase text-accent-cyan">Release suggestion · {analysis.telemetry.platform_fit.platform}</p><p className="mt-2 text-sm text-text-lcd">Hook window {analysis.telemetry.platform_fit.hook_window}</p><p className="mt-2 text-sm text-text-muted-steel">{analysis.telemetry.platform_fit.rationale}</p></div>
        </section>}

        {/* Hook detail */}
        <section className="mt-6 grid gap-4 md:grid-cols-[1.4fr_1fr]">
          <div className="rounded-2xl border border-border/60 glass-card p-6">
             <div className="text-xs uppercase tracking-[0.06em] text-muted-foreground">{analysis.source === "signal-only" ? "Segment to audition" : "Strongest hook"}</div>
            <blockquote
              className="mt-3 border-l-2 pl-4 text-2xl font-medium leading-snug text-foreground"
              style={{ borderColor: "var(--studio-amber)" }}
            >
              “{hook.hookLine}”
            </blockquote>
            <p className="mt-4 text-sm text-muted-foreground">{hook.reason}</p>
          </div>
          <div className="rounded-2xl border border-border/60 glass-card p-6">
            <div className="flex items-center gap-2 text-xs uppercase tracking-[0.06em] text-primary">
               <Zap className="h-3.5 w-3.5" /> {analysis.source === "signal-only" ? "Signal checks" : "Why it holds attention"}
            </div>
            <ul className="mt-4 space-y-3 text-sm">
               {<Reason value={Math.round(hook.hookScore)} label="Hook strength" color="var(--studio-amber)" />}
               {<Reason value={Math.round(hook.replayPotential)} label="Replay potential" color="var(--studio-cyan)" />}
              <Reason
                value={Math.round(((hook.endSec - hook.startSec) / Math.max(fallbackDuration, 1)) * 100)}
                label="Share of track"
                color="var(--studio-steel)"
              />
            </ul>
          </div>
        </section>
      </main>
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
      ? "var(--studio-cyan)"
      : accent === "highlight"
        ? "var(--studio-amber)"
        : undefined;
  return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-4">
      <div className="text-xs uppercase tracking-[0.06em] text-muted-foreground">{label}</div>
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
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono text-foreground/80">{value}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border/60">
        <span
          className="block h-full rounded-full"
          style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }}
        />
      </div>
    </li>
  );
}
