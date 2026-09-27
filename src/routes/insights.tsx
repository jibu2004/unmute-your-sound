import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Music,
  BookText,
  Quote,
  Mic2,
  CheckCircle2,
  AlertTriangle,
  Users,
  Target,
  Wand2,
  Repeat,
  ArrowRight,
  ArrowLeft,
  TrendingUp,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { FullAnalysis } from "@/lib/analysis-types";
import type { AudioMetrics } from "@/lib/analysis.server";
import { getAnalysisResult, getLatestAnalysis, getTrackAudioUrl, type StoredAnalysis } from "@/lib/analysis.functions";
import { TrackScrubber } from "@/components/TrackScrubber";
import { InsightsReview } from "@/components/InsightsReview";

type Stored = {
  input: { trackName: string; genre?: string; language?: string; mood?: string; intention?: string };
  result: FullAnalysis;
  audio?: AudioMetrics | null;
  trackId: string | null;
  durationSeconds: number | null;
  report: StoredAnalysis;
};

const PHASES = [
  { key: "processing", label: "AI Processing", icon: Sparkles, tone: "insight" as const },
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
          <button
            onClick={() => navigate({ to: "/upload" })}
            className="mt-6 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            Go to upload
          </button>
        </main>
      </div>
    );
  }

  if (!data) return null;
  const { input, result } = data;

  const prev = activeIdx > 0 ? PHASES[activeIdx - 1] : null;
  const next = activeIdx < PHASES.length - 1 ? PHASES[activeIdx + 1] : null;

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="anim-fade-up">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Analysis · {active.label}</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">
            {input.trackName}, <span className="text-gradient-insight">unmuted</span>
          </h1>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[260px_1fr]">
          {/* Stepper */}
          <aside className="lg:sticky lg:top-20 lg:self-start">
            <ol className="glass-card space-y-1 rounded-2xl p-2">
              {PHASES.map((p, i) => {
                const Icon = p.icon;
                const isActive = i === activeIdx;
                const isDone = i < activeIdx;
                return (
                  <li key={p.key}>
                    <button
                      onClick={() => go(p.key)}
                      className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                        isActive
                          ? "bg-primary/10 text-foreground"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground"
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 transition ${
                          isActive
                            ? `bg-${p.tone}/15 ring-${p.tone}/30 text-${p.tone}`
                            : isDone
                              ? "bg-primary/10 ring-primary/20 text-primary"
                              : "bg-muted ring-border text-muted-foreground"
                        }`}
                      >
                        {isDone ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] uppercase tracking-wider text-muted-foreground/80">
                          Phase {i + 1}
                        </div>
                        <div className={`truncate ${isActive ? "font-medium text-foreground" : ""}`}>{p.label}</div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>

          {/* Content */}
          <section className="anim-fade-up" key={active.key}>
            {active.key === "processing" && <ProcessingPhase result={result} input={input} audio={data.audio} />}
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
                  className="group inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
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

/* ===================== PHASE 1 ===================== */
function ProcessingPhase({
  result,
  input,
  audio,
}: {
  result: FullAnalysis;
  input: Stored["input"];
  audio?: AudioMetrics | null;
}) {
  const { phase1 } = result;
  return (
    <div className="space-y-4">
      <PhaseHeader
        tone="insight"
        chip="Phase 1"
        title="Creative & Lyrical Breakdown"
        subtitle="What the recording reveals about your sound."
      />

      {audio && (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <Label>Tempo</Label>
            <Body>{Math.round(audio.bpm)} BPM</Body>
          </Card>
          <Card>
            <Label>Key</Label>
            <Body>{audio.musicalKey}</Body>
          </Card>
          <Card>
            <Label>Energy</Label>
            <Body>{Math.round(audio.energy)} / 100</Body>
          </Card>
          <Card>
            <Label>Loudness</Label>
            <Body>{audio.loudnessImpression}</Body>
          </Card>
          <div className="md:col-span-4">
            <Card>
              <Label>Heard in the recording</Label>
              <Body muted>{audio.productionNotes}</Body>
              <div className="mt-3 flex flex-wrap gap-2">
                {audio.instrumentation.map((i) => (
                  <span key={i} className="rounded-full bg-insight/15 px-3 py-1 text-xs text-insight">
                    {i}
                  </span>
                ))}
              </div>
              <div className="mt-4 space-y-1.5">
                {audio.sections.map((sec, i) => (
                  <div key={i} className="flex items-baseline gap-3 text-sm">
                    <span className="w-28 shrink-0 font-medium">{sec.label}</span>
                    <span className="tabular-nums text-xs text-muted-foreground">
                      {Math.round(sec.startSec)}s–{Math.round(sec.endSec)}s
                    </span>
                    <span className="text-muted-foreground">{sec.note}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardIcon tone="insight" Icon={Sparkles} />
          <Label>Theme</Label>
          <Body>{phase1.theme}</Body>
        </Card>
        <Card>
          <CardIcon tone="insight" Icon={Music} />
          <Label>Genre reading</Label>
          <div className="mt-1 flex items-center gap-2 text-sm font-medium">
            {phase1.genreReading.aligned ? (
              <CheckCircle2 className="h-4 w-4 text-primary" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-highlight" />
            )}
            <span>
              {input.genre ? `${input.genre} · ${phase1.genreReading.aligned ? "Aligned" : "Drift detected"}` : "AI genre reading"}
            </span>
          </div>
          <Body muted>{phase1.genreReading.verdict}</Body>
        </Card>
        <Card>
          <CardIcon tone="insight" Icon={BookText} />
          <Label>Lyrical insight</Label>
          <Body>
            {phase1.lyricsInsight.tone} · {phase1.lyricsInsight.subject}
          </Body>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Quote className="h-4 w-4 text-insight" /> Lyrical message
          </div>
          <Body muted>{phase1.lyricsInsight.message}</Body>
          {phase1.lyricsInsight.hooks.length > 0 && (
            <div className="mt-4">
              <Label>Hook phrases</Label>
              <ul className="mt-2 space-y-1.5">
                {phase1.lyricsInsight.hooks.map((h, i) => (
                  <li
                    key={i}
                    className="rounded-md border border-border bg-surface/40 px-3 py-2 text-sm italic text-foreground/90"
                  >
                   {h}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-highlight" /> Mood signature
          </div>
          <div className="flex flex-wrap gap-2">
            {phase1.moodSignature.map((m, i) => (
              <span
                key={i}
                className="rounded-full bg-highlight/15 px-3 py-1 text-xs font-medium text-highlight"
              >
                {m}
              </span>
            ))}
          </div>
          <div className="mt-6 rounded-xl border border-primary/30 bg-primary/5 p-4">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-primary">
              <Mic2 className="h-3.5 w-3.5" />
              Producer note
            </div>
            <Body>{phase1.producerNote}</Body>
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ===================== PHASE 2 — HOOK ===================== */
function HookPhase({
  result,
  trackId,
  trackTitle,
  durationSeconds,
}: {
  result: FullAnalysis;
  trackId: string | null;
  trackTitle: string;
  durationSeconds: number | null;
}) {
  const { hook } = result;
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState(Boolean(trackId));

  useEffect(() => {
    if (!trackId) {
      setLoadingAudio(false);
      return;
    }
    let active = true;
    setLoadingAudio(true);
    (async () => {
      try {
        const signed = await getTrackAudioUrl({ data: { trackId } });
        if (active) setAudioUrl(signed.url);
      } catch {
        if (active) setAudioUrl(null);
      } finally {
        if (active) setLoadingAudio(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [trackId]);

  return (
    <div className="space-y-4">
      <PhaseHeader
        tone="highlight"
        chip="Phase 2"
        title="Hook Analysis"
        subtitle="The moment listeners stop scrolling."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">Hook detected</div>
            <div className="text-xs text-muted-foreground">
              {fmt(hook.startSec)} — {fmt(hook.endSec)} · highest emotional spike
            </div>
          </div>
          <span className="rounded-full bg-highlight/15 px-3 py-1 font-mono text-sm text-highlight">
            {Math.round(hook.hookScore)}% potential
          </span>
        </div>

        <div className="mt-6">
          <TrackScrubber
            audioUrl={audioUrl}
            loading={loadingAudio}
            hookStart={hook.startSec}
            hookEnd={hook.endSec}
            fallbackDuration={durationSeconds || Math.max(hook.endSec + 20, 120)}
            seedLabel={trackTitle + hook.hookLine}
            compact
            emptyMessage="No audio available for this track yet."
          />
        </div>

        <div className="mt-5 rounded-xl border border-highlight/25 bg-highlight/5 p-4">
          <Label>Hook line</Label>
           <p className="mt-1 text-base italic text-foreground/90">{hook.hookLine}</p>
        </div>
      </Card>


      <div className="grid gap-4 md:grid-cols-3">
        <Stat label="Hook score" value={`${Math.round(hook.hookScore)}`} unit="/100" tone="highlight" />
        <Stat label="Replay potential" value={`${Math.round(hook.replayPotential)}`} unit="/100" tone="primary" />
        <Stat label="Window" value={`${Math.round(hook.endSec - hook.startSec)}`} unit="sec" tone="insight" />
      </div>

      <Card>
        <Label>Why it works</Label>
        <Body muted>{hook.reason}</Body>
      </Card>
    </div>
  );
}

/* ===================== PHASE 3 — AUDIENCE ===================== */
function AudiencePhase({ result }: { result: FullAnalysis }) {
  const { audience } = result;
  return (
    <div className="space-y-4">
      <PhaseHeader
        tone="insight"
        chip="Phase 3"
        title="Audience Analysis"
        subtitle="Who connects with this sound, and how strongly."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2">
          <Card>
            <Label>Primary listener</Label>
            <Body>{audience.primaryListener}</Body>

            <div className="mt-6 space-y-4">
              {audience.clusters.map((c, i) => (
                <div key={i} className="rounded-xl border border-border bg-surface/40 p-4">
                  <div className="flex items-center justify-between text-sm">
                    <div>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">{c.ageRange}</div>
                    </div>
                    <div className="font-mono text-sm text-insight">{Math.round(c.affinity)}%</div>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-insight transition-[width] duration-700"
                      style={{ width: `${c.affinity}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{c.description}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <Label>Engagement prediction</Label>
            <RingMeter value={audience.engagementPrediction} tone="insight" />
            <Body muted>
              Likelihood listeners will save, share, or repeat the track based on emotional and lyrical signals.
            </Body>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ===================== PHASE 4 — PLATFORMS ===================== */
function PlatformsPhase({ result }: { result: FullAnalysis }) {
  const { platforms } = result;
  return (
    <div className="space-y-4">
      <PhaseHeader
        tone="primary"
        chip="Phase 4"
        title="Platform Fit"
        subtitle="Where this track is most likely to resonate."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Label>Best platform</Label>
            <div className="mt-1 text-2xl font-semibold tracking-tight">{platforms.bestPlatform}</div>
          </div>
          <div className="rounded-full bg-primary/15 px-3 py-1 text-xs text-primary">
            {platforms.releaseStrategy}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {platforms.fits.map((f, i) => (
          <div
            key={i}
            className="glass-card group rounded-2xl p-5 transition-transform hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">{f.platform}</div>
              <div className="font-mono text-xl text-primary">{Math.round(f.score)}</div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-[width] duration-700"
                style={{ width: `${f.score}%` }}
              />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{f.reason}</p>
            <div className="mt-3 flex items-center gap-2 text-xs">
              <TrendingUp className="h-3.5 w-3.5 text-highlight" />
              <span className="text-muted-foreground">Projected reach</span>
              <span className="font-mono text-foreground/90">{f.projectedReach}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ===================== PHASE 5 — IMPROVEMENTS ===================== */
function ImprovementsPhase({ result }: { result: FullAnalysis }) {
  const { improvements } = result;
  return (
    <div className="space-y-4">
      <PhaseHeader
        tone="highlight"
        chip="Phase 5"
        title="Track Improvements"
        subtitle="Targeted producer guidance grounded in your input."
      />

      <div className="grid gap-4 md:grid-cols-2">
        {improvements.map((imp, i) => {
          const tone =
            imp.priority === "high"
              ? "text-destructive bg-destructive/10 ring-destructive/20"
              : imp.priority === "medium"
                ? "text-highlight bg-highlight/10 ring-highlight/20"
                : "text-insight bg-insight/10 ring-insight/20";
          return (
            <div key={i} className="glass-card rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2 text-sm font-semibold">
                  <Wand2 className="h-4 w-4 text-highlight" />
                  {imp.area}
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] uppercase tracking-wider ring-1 ${tone}`}>
                  {imp.priority}
                </span>
              </div>
              <p className="mt-3 text-sm text-foreground/85">{imp.suggestion}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ===================== PHASE 6 — CONSISTENCY ===================== */
function ConsistencyPhase({ result }: { result: FullAnalysis }) {
  const { consistency } = result;
  return (
    <div className="space-y-4">
      <PhaseHeader
        tone="primary"
        chip="Phase 6"
        title="Consistency & Upload Strategy"
        subtitle="Sustaining momentum after release."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <Label>Upload frequency</Label>
          <Body>{consistency.uploadFrequency}</Body>
        </Card>
        <Card>
          <Label>Audience retention</Label>
          <Body>{consistency.retentionTip}</Body>
        </Card>
        <Card>
          <Label>Release cadence</Label>
          <Body>{consistency.releaseCadence}</Body>
        </Card>
        <Card>
          <Label>Growth insight</Label>
          <Body>{consistency.growthInsight}</Body>
        </Card>
      </div>
    </div>
  );
}

/* ===================== PRIMITIVES ===================== */
function PhaseHeader({
  chip,
  title,
  subtitle,
  tone,
}: {
  chip: string;
  title: string;
  subtitle: string;
  tone: "insight" | "highlight" | "primary";
}) {
  const c =
    tone === "insight"
      ? "bg-insight/15 text-insight"
      : tone === "highlight"
        ? "bg-highlight/15 text-highlight"
        : "bg-primary/15 text-primary";
  return (
    <div className="mb-2 flex flex-wrap items-center gap-3">
      <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider ${c}`}>
        {chip}
      </span>
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <span className="text-sm text-muted-foreground">— {subtitle}</span>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="glass-card rounded-2xl p-5">{children}</div>;
}
function CardIcon({ tone, Icon }: { tone: "insight" | "highlight" | "primary"; Icon: React.ComponentType<{ className?: string }> }) {
  const c =
    tone === "insight"
      ? "bg-insight/10 ring-insight/20 text-insight"
      : tone === "highlight"
        ? "bg-highlight/10 ring-highlight/20 text-highlight"
        : "bg-primary/10 ring-primary/20 text-primary";
  return (
    <div className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ring-1 ${c}`}>
      <Icon className="h-4 w-4" />
    </div>
  );
}
function Label({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 text-xs uppercase tracking-wider text-muted-foreground">{children}</div>;
}
function Body({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return <p className={`mt-1 text-sm ${muted ? "text-muted-foreground" : "text-foreground/90"}`}>{children}</p>;
}
function Stat({
  label,
  value,
  unit,
  tone,
}: {
  label: string;
  value: string;
  unit?: string;
  tone: "primary" | "insight" | "highlight";
}) {
  const color = tone === "primary" ? "text-primary" : tone === "insight" ? "text-insight" : "text-highlight";
  return (
    <div className="glass-card rounded-2xl p-5">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-2 font-mono text-3xl font-semibold tracking-tight ${color}`}>
        {value}
        {unit && <span className="ml-1 text-base text-muted-foreground">{unit}</span>}
      </div>
    </div>
  );
}
function RingMeter({ value, tone }: { value: number; tone: "insight" | "primary" | "highlight" }) {
  const stroke = tone === "insight" ? "stroke-insight" : tone === "highlight" ? "stroke-highlight" : "stroke-primary";
  const text = tone === "insight" ? "text-insight" : tone === "highlight" ? "text-highlight" : "text-primary";
  const r = 42;
  const c = 2 * Math.PI * r;
  const offset = useMemo(() => c * (1 - Math.max(0, Math.min(100, value)) / 100), [c, value]);
  return (
    <div className="mt-3 flex items-center justify-center">
      <div className="relative h-32 w-32">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={r} className="fill-none stroke-muted" strokeWidth="8" />
          <circle
            cx="50"
            cy="50"
            r={r}
            className={`fill-none ${stroke} transition-[stroke-dashoffset] duration-1000`}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className={`font-mono text-2xl font-semibold ${text}`}>{Math.round(value)}</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">/100</div>
        </div>
      </div>
    </div>
  );
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
