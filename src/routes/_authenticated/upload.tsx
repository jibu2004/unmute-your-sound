import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { Upload as UploadIcon, FileMusic, X, AlertCircle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { saveAudioFile } from "@/lib/audio-store";
import { supabase } from "@/integrations/supabase/client";
import { runAnalysisJob } from "@/lib/analysis.functions";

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

const MAX_BYTES = 50 * 1024 * 1024;
const ALLOWED = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/mp4", "audio/x-m4a", "audio/m4a"];
const PLATFORMS = ["Spotify", "TikTok", "YouTube", "Instagram", "Apple Music", "SoundCloud"];

function extensionOf(file: File) {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,4}$/.test(fromName)) return fromName;
  if (file.type.includes("wav")) return "wav";
  if (file.type.includes("mp4") || file.type.includes("m4a")) return "m4a";
  return "mp3";
}

function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => done(null);
    audio.src = url;
  });
}

function UploadPage() {
  const navigate = useNavigate();
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artistName, setArtistName] = useState("");
  const [genre, setGenre] = useState("");
  const [audience, setAudience] = useState("");
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [releaseGoal, setReleaseGoal] = useState("");
  const [references, setReferences] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [intention, setIntention] = useState("");
  const [consent, setConsent] = useState(false);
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
      setError("That file is larger than 50 MB.");
      return;
    }
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  }

  function togglePlatform(p: string) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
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

      setStageLabel("Creating track…");
      const { data: inserted, error: insertError } = await supabase
        .from("tracks")
        .insert({
          user_id: userId,
          title: title.trim(),
          artist_name: artistName.trim() || null,
          genre: genre.trim() || null,
          target_audience: audience.trim() || null,
          target_platforms: platforms.length ? platforms : null,
          release_goal: releaseGoal.trim() || null,
          reference_tracks: references.trim() || null,
          lyrics: lyrics.trim() || null,
          artist_intention: intention.trim() || null,
          status: "uploaded",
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
      const duration = await readDuration(file);
      const { error: updateError } = await supabase
        .from("tracks")
        .update({
          storage_path: key,
          original_filename: file.name,
          mime_type: file.type || null,
          file_size_bytes: file.size,
          duration_seconds: duration,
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
      void runAnalysisJob({ data: { jobId: job.id } }).catch(() => undefined);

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
          <div className="text-xs uppercase tracking-wider text-muted-foreground">New analysis</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Upload your track</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            MP3, WAV or M4A up to 50 MB. Your audio is stored privately — only you can access it.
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
                  {(file.size / (1024 * 1024)).toFixed(1)} MB · fill details below
                </div>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); setFile(null); }}
                className="ml-2 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 ring-1 ring-primary/30">
                <UploadIcon className="h-6 w-6 text-primary" />
              </div>
              <div className="mt-4 text-base font-medium">Drag & drop your track</div>
              <div className="mt-1 text-sm text-muted-foreground">or click to browse · MP3, WAV, M4A · max 50 MB</div>
            </>
          )}
        </div>

        <section className="mt-8 grid gap-4 md:grid-cols-2">
          <Field label="Track title *" value={title} onChange={setTitle} placeholder="e.g. Tungsten Nights" />
          <Field label="Artist name" value={artistName} onChange={setArtistName} placeholder="e.g. NOVA" />
          <Field label="Genre" value={genre} onChange={setGenre} placeholder="e.g. Lo-fi, Alt R&B" />
          <Field label="Target audience" value={audience} onChange={setAudience} placeholder="e.g. late-night listeners, 18–28" />

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
              Target platforms
            </label>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => {
                const on = platforms.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePlatform(p)}
                    className={`rounded-full border px-3 py-1.5 text-xs transition ${
                      on
                        ? "border-primary/50 bg-primary/10 text-primary"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
              Release goal
            </label>
            <textarea
              value={releaseGoal}
              onChange={(e) => setReleaseGoal(e.target.value)}
              rows={3}
              placeholder="What do you want this release to achieve?"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
              Lyrics / hook lines
            </label>
            <textarea
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              rows={6}
              placeholder="Paste your lyrics so the analysis can quote them verbatim (optional — the AI still listens to the audio)"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
              Artist intention
            </label>
            <textarea
              value={intention}
              onChange={(e) => setIntention(e.target.value)}
              rows={2}
              placeholder="What should this track make people feel or do?"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
              Reference artists / tracks
            </label>
            <textarea
              value={references}
              onChange={(e) => setReferences(e.target.value)}
              rows={2}
              placeholder="Sonic references that place your track"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
        </section>

        <label className="mt-6 flex items-start gap-3 rounded-md border border-border bg-card/60 p-4 text-sm">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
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
          <button
            onClick={submit}
            disabled={!ready || busy}
            className="rounded-md bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Uploading…" : "Start analysis"}
          </button>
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
      <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
      />
    </div>
  );
}
