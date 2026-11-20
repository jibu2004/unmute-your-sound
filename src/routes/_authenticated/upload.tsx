import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { Upload as UploadIcon, FileMusic, X, AlertCircle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { saveAudioFile } from "@/lib/audio-store";
import { supabase } from "@/integrations/supabase/client";
import { runAnalysisJob } from "@/lib/analysis.functions";
import { processAudio } from "@/lib/audio-processor";
import { Button } from "@/components/ui/button";
import { TabCaptureButton } from "@/components/TabCaptureButton";

export const Route = createFileRoute("/_authenticated/upload")({
  head: () => ({
    meta: [
      { title: "Upload a track — UNMUTE" },
      { name: "description", content: "Upload your track securely and queue it for AI analysis." },
      { property: "og:title", content: "Upload a track — UNMUTE" },
      { property: "og:description", content: "Upload your track securely and queue it for AI analysis." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UploadPage,
});

const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/mp4", "audio/x-m4a", "audio/m4a"];

function extensionOf(file: File) {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,4}$/.test(fromName)) return fromName;
  if (file.type.includes("wav")) return "wav";
  if (file.type.includes("mp4") || file.type.includes("m4a")) return "m4a";
  return "mp3";
}

function UploadPage() {
  const navigate = useNavigate();
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [consent, setConsent] = useState(false);
  const [genre, setGenre] = useState("");
  const [vocals, setVocals] = useState<"" | "Vocal" | "Instrumental">("");
  const [goal, setGoal] = useState<"" | "Spotify" | "TikTok" | "Club">("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stageLabel, setStageLabel] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(f: File | null | undefined) {
    if (!f) return;
    setError(null);
    const ext = extensionOf(f);
    if (!ALLOWED.includes(f.type) && !["mp3", "wav", "m4a"].includes(ext)) {
      setError("Unsupported format. Upload an MP3, WAV or M4A file.");
      return;
    }
    if (f.size > MAX_BYTES) {
      setError("Choose a file under 20 MB for browser audio measurement.");
      return;
    }
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  }

  const ready = Boolean(file && title.trim() && consent);

  async function submit() {
    if (!file || !ready || busy) return;
    setError(null);
    setBusy(true);

    let trackId: string | null = null;
    let objectKey: string | null = null;

    try {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) throw new Error("Your session expired. Please sign in again.");

      setStageLabel("Measuring audio…");
      const metrics = await processAudio(file, { vocalPresence: vocals || null });

      setStageLabel("Creating track…");
      const { data: inserted, error: insertError } = await supabase
        .from("tracks")
        .insert({
          user_id: userId,
          title: title.trim(),
          status: "uploaded",
          genre: genre.trim() || null,
          release_goal: goal ? `Primary goal: ${goal === "Club" ? "Club / DJ play" : goal === "TikTok" ? "TikTok / short-form virality" : "Spotify algorithmic discovery"}` : null,
        })
        .select("id")
        .single();
      if (insertError) throw new Error(insertError.message);
      trackId = inserted.id;

      setStageLabel("Uploading audio…");
      const key = `${userId}/${trackId}/original.${extensionOf(file)}`;
      const { error: uploadError } = await supabase.storage
        .from("tracks")
        .upload(key, file, { contentType: file.type || undefined, upsert: true });
      if (uploadError) {
        await supabase.from("tracks").delete().eq("id", trackId);
        trackId = null;
        throw new Error(uploadError.message);
      }
      objectKey = key;

      setStageLabel("Saving details…");
      const { error: updateError } = await supabase
        .from("tracks")
        .update({
          storage_path: key,
          original_filename: file.name,
          mime_type: file.type || null,
          file_size_bytes: file.size,
          duration_seconds: metrics.durationSeconds,
        })
        .eq("id", trackId);
      if (updateError) throw new Error(updateError.message);

      setStageLabel("Queuing analysis…");
      const { data: job, error: jobError } = await supabase
        .from("analysis_jobs")
        .insert({
          track_id: trackId,
          user_id: userId,
          status: "queued",
          progress: 0,
          current_stage: 1,
          current_stage_name: "Intake",
        })
        .select("id")
        .single();
      if (jobError) throw new Error(jobError.message);

      try {
        await saveAudioFile(file);
      } catch {
        /* local playback cache is best-effort */
      }

      // Kick off the real AI pipeline; the analysis page streams live progress.
      void runAnalysisJob({ data: { jobId: job.id, metrics } }).catch(() => undefined);

      navigate({ to: "/analysis/$jobId", params: { jobId: job.id } });
      return;
    } catch (err) {
      // Roll back anything created before the failure.
      if (objectKey) await supabase.storage.from("tracks").remove([objectKey]).catch(() => undefined);
      if (trackId) await supabase.from("tracks").delete().eq("id", trackId);
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    } finally {
      setBusy(false);
      setStageLabel("");
    }
  }

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="anim-fade-up">
          <div className="text-xs uppercase tracking-[0.06em] text-muted-foreground">New analysis</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Upload your track</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Add your audio and a title. UNMUTE measures the recording on your device, then uses the summary for guidance. MP3, WAV or M4A, up to 20 MB.
          </p>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
          onClick={() => inputRef.current?.click()}
          className={`mt-8 cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition ${
            drag ? "border-primary bg-primary/5" : "border-border bg-card/40 hover:bg-card/60"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="audio/mpeg,audio/wav,audio/mp4,.mp3,.wav,.m4a"
            className="hidden"
            onChange={(e) => pick(e.target.files?.[0])}
          />
          {file ? (
            <div className="flex items-center justify-center gap-3">
              <FileMusic className="h-6 w-6 text-primary" />
              <div className="text-left">
                <div className="font-medium">{file.name}</div>
                <div className="text-xs text-muted-foreground">
                  {(file.size / (1024 * 1024)).toFixed(1)} MB · ready to analyze
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove selected audio"
                onClick={(e) => { e.stopPropagation(); setFile(null); }}
                className="ml-2 text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 ring-1 ring-primary/30">
                <UploadIcon className="h-6 w-6 text-primary" />
              </div>
              <div className="mt-4 text-base font-medium">Drag & drop your track</div>
              <div className="mt-1 text-sm text-muted-foreground">or click to browse · MP3, WAV, M4A · max 20 MB</div>
            </>
          )}
        </div>

      <TabCaptureButton onFile={(f) => pick(f)} />

        <section className="mt-8">
          <Field label="Track title *" value={title} onChange={setTitle} placeholder="e.g. Tungsten Nights" />
          <p className="mt-6 text-xs uppercase tracking-[0.06em] text-muted-foreground">Optional · sharper strategy</p>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            <Field label="Intended genre" value={genre} onChange={setGenre} placeholder="e.g. Melodic techno" />
            <Choice label="Vocal presence" value={vocals} onChange={(v) => setVocals(v as typeof vocals)} options={["Vocal", "Instrumental"]} />
            <Choice label="Primary goal" value={goal} onChange={(v) => setGoal(v as typeof goal)} options={["Spotify", "TikTok", "Club"]} />
          </div>
        </section>

        <label className="mt-6 flex items-start gap-3 rounded-md border border-border bg-card/60 p-4 text-sm">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-accent-cyan"
          />
          <span className="text-muted-foreground">
            I own this recording or have permission to upload and analyze it.
          </span>
        </label>

        {error && (
          <div className="mt-6 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-8 flex items-center justify-end gap-4">
          {stageLabel && <span className="text-xs text-muted-foreground">{stageLabel}</span>}
          <Button
            onClick={submit}
            disabled={!ready || busy}
            className="px-6"
          >
            {busy ? "Uploading…" : "Start analysis"}
          </Button>
        </div>
      </main>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs uppercase tracking-[0.06em] text-muted-foreground">{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
      />
    </div>
  );
}

function Choice({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs uppercase tracking-[0.06em] text-muted-foreground">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
      >
        <option value="">Not specified</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}
