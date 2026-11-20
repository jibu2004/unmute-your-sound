import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Sparkles, CheckCircle2, Users, Target, Wand2, Repeat, ArrowRight, ArrowLeft, TrendingUp, FileMusic, Upload as UploadIcon, AlertCircle, Lock } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { TabCaptureButton } from "@/components/TabCaptureButton";
import { StudioMentor } from "@/components/StudioMentor";
import { GuitarArrangerButton } from "@/components/SoloArchitect";
import { PhaseOneDiagnostic } from "@/components/PhaseOneDiagnostic";
import { HookPhase, AudiencePhase, PlatformsPhase, ImprovementsPhase, ConsistencyPhase } from "@/components/RemainingPhases";
import type { FullAnalysis } from "@/lib/analysis-types";
import type { AudioMetrics } from "@/lib/audio-metrics";
import { processAudio } from "@/lib/audio-processor";
import { saveAudioFile, getAudioUrl } from "@/lib/audio-store";
import { runDemoAnalysis } from "@/lib/demo.functions";
import { DEMO_PREFIX } from "@/lib/track-audio";
import { supabase } from "@/integrations/supabase/client";

const PHASES = [
  { key: "processing", label: "Sonic Diagnostic", icon: Sparkles },
  { key: "hook", label: "Hook Analysis", icon: Repeat },
  { key: "audience", label: "Audience", icon: Users },
  { key: "platforms", label: "Platform Fit", icon: Target },
  { key: "improvements", label: "Improvements", icon: Wand2 },
  { key: "consistency", label: "Strategy", icon: TrendingUp },
] as const;
type PhaseKey = (typeof PHASES)[number]["key"];

type DemoReport = { trackId: string; title: string; result: FullAnalysis; audio: AudioMetrics };
const SS_REPORT = "unmute:demoReport";
const MAX_BYTES = 20 * 1024 * 1024;

export const Route = createFileRoute("/demo")({
  head: () => ({
    meta: [
      { title: "Try UNMUTE free — no sign-up demo" },
      { name: "description", content: "Drop a track and explore all six phases of UNMUTE's music intelligence report without creating an account." },
      { property: "og:title", content: "Try UNMUTE free — no sign-up demo" },
      { property: "og:description", content: "Drop a track and explore all six phases of UNMUTE's music intelligence report without creating an account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DemoPage,
});

function DemoPage() {
  const [report, setReport] = useState<DemoReport | null>(null);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SS_REPORT);
      if (raw && getAudioUrl()) setReport(JSON.parse(raw) as DemoReport);
    } catch { /* ignore */ }
    setRestored(true);
  }, []);

  function reset() {
    sessionStorage.removeItem(SS_REPORT);
    setReport(null);
  }

  return (
    <div className="min-h-screen bg-surface-base">
      <header className="sticky top-0 z-40 border-b border-surface-border bg-surface-base/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-6">
          <Logo />
          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-xs uppercase text-text-muted-steel sm:inline">Demo mode · nothing is saved</span>
            <Button asChild size="sm" variant="outline" className="border-surface-border text-text-lcd">
              <Link to="/auth">Sign in</Link>
            </Button>
          </div>
        </div>
      </header>
      {!restored ? null : report ? <DemoReportView report={report} onReset={reset} /> : <DemoUpload onDone={(r) => { setReport(r); try { sessionStorage.setItem(SS_REPORT, JSON.stringify(r)); } catch { /* ignore */ } }} />}
    </div>
  );
}

function DemoUpload({ onDone }: { onDone: (r: DemoReport) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [genre, setGenre] = useState("");
  const [vocals, setVocals] = useState<"" | "Vocal" | "Instrumental">("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(f: File | null | undefined) {
    if (!f) return;
    setError(null);
    const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
    if (!f.type.startsWith("audio/") && !["mp3", "wav", "m4a"].includes(ext)) return setError("Upload an MP3, WAV or M4A file.");
    if (f.size > MAX_BYTES) return setError("Choose a file under 20 MB.");
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  }

  async function submit() {
    if (!file || !title.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setStage("Measuring audio on your device…");
      const metrics = await processAudio(file, { vocalPresence: vocals || null });
      await saveAudioFile(file).catch(() => undefined);
      setStage("Interpreting measurements…");
      const res = await runDemoAnalysis({ data: { title: title.trim(), genre: genre.trim() || undefined, metrics } });
      if (!res.ok) throw new Error(res.error);
      onDone({ trackId: `${DEMO_PREFIX}${Date.now().toString(36)}`, title: title.trim(), result: res.report, audio: res.audio });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed. Please retry.");
    } finally {
      setBusy(false);
      setStage("");
    }
  }

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-6 py-12">
      <div className="font-mono text-xs uppercase text-accent-cyan">Free demo · no account needed</div>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-text-lcd md:text-4xl">Drop a track. Explore all six phases.</h1>
      <p className="mt-3 text-sm text-text-muted-steel">Your audio is measured in your browser and is not stored. Sign in only when you want to download the final production brief.</p>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }}
        className="mt-8 w-full rounded-sm border-2 border-dashed border-surface-border bg-surface-panel p-10 text-center transition hover:border-accent-cyan/60"
      >
        <input ref={inputRef} type="file" accept="audio/mpeg,audio/wav,audio/mp4,.mp3,.wav,.m4a" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        {file ? (
          <span className="flex items-center justify-center gap-3 text-text-lcd"><FileMusic className="h-5 w-5 text-accent-cyan" />{file.name} · {(file.size / 1048576).toFixed(1)} MB</span>
        ) : (
          <span className="flex flex-col items-center gap-2 text-text-muted-steel"><UploadIcon className="h-6 w-6 text-accent-cyan" />Click or drop an MP3, WAV or M4A (max 20 MB)</span>
        )}
      </button>

      <TabCaptureButton onFile={(f) => pick(f)} />

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-xs text-text-muted-steel sm:col-span-3">Track name
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="h-10 rounded-sm border border-surface-border bg-surface-panel px-3 text-sm text-text-lcd" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-muted-steel sm:col-span-2">Genre (optional)
          <input value={genre} onChange={(e) => setGenre(e.target.value)} maxLength={60} className="h-10 rounded-sm border border-surface-border bg-surface-panel px-3 text-sm text-text-lcd" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-muted-steel">Vocals
          <select value={vocals} onChange={(e) => setVocals(e.target.value as typeof vocals)} className="h-10 rounded-sm border border-surface-border bg-surface-panel px-2 text-sm text-text-lcd">
            <option value="">Not sure</option><option value="Vocal">Vocal</option><option value="Instrumental">Instrumental</option>
          </select>
        </label>
      </div>

      {error && <p className="mt-4 flex items-center gap-2 text-sm text-destructive"><AlertCircle className="h-4 w-4" />{error}</p>}

      <Button type="button" onClick={() => void submit()} disabled={!file || !title.trim() || busy} className="mt-6 w-full bg-accent-cyan text-surface-base hover:bg-accent-cyan/80">
        {busy ? stage : <>Analyze my track <ArrowRight className="h-4 w-4" /></>}
      </Button>
    </main>
  );
}

function DemoReportView({ report, onReset }: { report: DemoReport; onReset: () => void }) {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<PhaseKey>("processing");
  const idx = PHASES.findIndex((p) => p.key === phase);
  const prev = idx > 0 ? PHASES[idx - 1] : null;
  const next = idx < PHASES.length - 1 ? PHASES[idx + 1] : null;
  const { result, audio, trackId, title } = report;

  const go = (k: PhaseKey) => { setPhase(k); window.scrollTo({ top: 0 }); };
  useEffect(() => { const h = (e: Event) => go((e as CustomEvent).detail.phase); window.addEventListener("unmute:go-phase", h); return () => window.removeEventListener("unmute:go-phase", h); });

  async function lockExport() {
    const { data } = await supabase.auth.getSession();
    if (data.session) return false;
    toast("Sign in to download your production brief", { description: "Your demo report stays in this tab while you sign in." });
    navigate({ to: "/auth" });
    return true;
  }

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-7xl px-6 py-10 pb-32">
      <StudioMentor phase={phase} audio={audio} trackId={trackId} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-xs uppercase text-text-muted-steel">Demo analysis · {PHASES[idx].label}</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-text-lcd md:text-4xl">{title}, <span className="text-accent-cyan">unmuted</span></h1>
        </div>
        <div className="flex flex-wrap gap-2"><GuitarArrangerButton audio={audio} trackId={trackId} />
        <Button type="button" variant="outline" onClick={onReset} className="border-surface-border text-text-lcd">Try another track</Button></div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="sticky top-14 z-30 -mx-6 bg-surface-base/95 px-6 py-2 backdrop-blur lg:top-20 lg:mx-0 lg:self-start lg:bg-transparent lg:p-0">
          <ol className="grid grid-cols-6 gap-1 rounded-sm border border-surface-border bg-surface-panel p-1 sm:p-2 lg:block lg:space-y-1">
            {PHASES.map((p, i) => {
              const Icon = p.icon;
              const active = i === idx;
              return (
                <li key={p.key}>
                  <Button type="button" variant="ghost" aria-label={`Phase ${i + 1} ${p.label}`} aria-current={active ? "step" : undefined} onClick={() => go(p.key)}
                    className={`h-full w-full min-w-0 flex-col justify-start gap-1 rounded-sm px-1 py-2 text-xs sm:flex-row sm:gap-2 lg:px-3 lg:text-sm ${active ? "bg-accent-cyan/10 text-text-lcd" : "text-text-muted-steel hover:bg-surface-border hover:text-text-lcd"}`}>
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-sm ring-1 ${active || i < idx ? "bg-accent-cyan/10 text-accent-cyan ring-accent-cyan/30" : "bg-surface-border text-text-muted-steel ring-surface-border"}`}>
                      {i < idx ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                    </span>
                    <span className="hidden truncate sm:block">{p.label}</span>
                  </Button>
                </li>
              );
            })}
          </ol>
        </aside>

        <section className="min-w-0" key={phase}>
          {phase === "processing" && <PhaseOneDiagnostic result={result} audio={audio} trackId={trackId} durationSeconds={audio.durationSeconds} />}
          {phase === "hook" && <HookPhase measured bpm={audio.bpm ?? null} result={result} trackId={trackId} trackTitle={title} durationSeconds={audio.durationSeconds} />}
          {phase === "audience" && <AudiencePhase result={result} trackId={trackId} />}
          {phase === "platforms" && <PlatformsPhase result={result} trackId={trackId} />}
          {phase === "improvements" && <ImprovementsPhase result={result} trackId={trackId} />}
          {phase === "consistency" && (
            <>
              <div className="mb-4 flex items-center gap-2 rounded-sm border border-accent-amber/40 bg-accent-amber/5 px-4 py-3 text-sm text-text-lcd">
                <Lock className="h-4 w-4 text-accent-amber" /> Sign in to download the full production brief and save this track to your library.
              </div>
              <ConsistencyPhase result={result} trackId={trackId} trackTitle={title} audio={audio} onLockedExport={lockExport} />
            </>
          )}

          <div className="mt-10 flex items-center justify-between">
            {prev ? <Button variant="outline" onClick={() => go(prev.key)} className="border-surface-border text-text-lcd"><ArrowLeft className="h-4 w-4" /> {prev.label}</Button> : <span />}
            {next
              ? <Button onClick={() => go(next.key)} className="bg-accent-cyan text-surface-base hover:bg-accent-cyan/80">{next.label} <ArrowRight className="h-4 w-4" /></Button>
              : <Button asChild className="bg-accent-cyan text-surface-base hover:bg-accent-cyan/80"><Link to="/auth">Sign in to save &amp; download <ArrowRight className="h-4 w-4" /></Link></Button>}
          </div>
        </section>
      </div>
    </main>
  );
}
