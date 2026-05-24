import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { Upload as UploadIcon, FileMusic, X, AlertCircle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { saveAudioFile } from "@/lib/audio-store";

export const Route = createFileRoute("/upload")({
  head: () => ({
    meta: [
      { title: "Upload — UNMUTE" },
      { name: "description", content: "Drop a track and AI analysis begins instantly." },
    ],
  }),
  component: UploadPage,
});

function UploadPage() {
  const navigate = useNavigate();
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [trackName, setTrackName] = useState("");
  const [genre, setGenre] = useState("");
  const [language, setLanguage] = useState("");
  const [mood, setMood] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [intention, setIntention] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(f: File | null | undefined) {
    if (!f) return;
    setFile(f);
    if (!trackName) setTrackName(f.name.replace(/\.[^.]+$/, ""));
  }

  async function startAnalysis() {
    setError(null);
    if (!file) {
      setError("Please upload an audio file first.");
      return;
    }
    if (!trackName.trim()) {
      setError("Track name is required.");
      return;
    }
    if (lyrics.trim().length < 10) {
      setError("Please paste lyrics or at least your hook lines (min 10 characters).");
      return;
    }
    const payload = {
      trackName: trackName.trim(),
      genre: genre.trim(),
      language: language.trim(),
      mood: mood.trim(),
      lyrics: lyrics.trim(),
      intention: intention.trim(),
      fileName: file.name,
    };
    sessionStorage.setItem("unmute:input", JSON.stringify(payload));
    sessionStorage.removeItem("unmute:phase1");
    try {
      await saveAudioFile(file);
    } catch (e) {
      console.error("Failed to persist audio", e);
    }
    navigate({ to: "/analyzing", search: { name: payload.trackName } });
  }

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="anim-fade-up">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">New analysis</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Upload your track</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Lyrics power Phase 1 — AI listens to what you mean, not just what you play.
          </p>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          onClick={() => inputRef.current?.click()}
          className={`mt-8 cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition ${
            drag ? "border-primary bg-primary/5" : "border-border bg-card/40 hover:bg-card/60"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="audio/mpeg,audio/wav,.mp3,.wav"
            className="hidden"
            onChange={(e) => pick(e.target.files?.[0])}
          />
          {file ? (
            <div className="flex items-center justify-center gap-3">
              <FileMusic className="h-6 w-6 text-primary" />
              <div className="text-left">
                <div className="font-medium">{file.name}</div>
                <div className="text-xs text-muted-foreground">Ready · fill metadata below</div>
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
              <div className="mt-1 text-sm text-muted-foreground">or click to browse · MP3, WAV</div>
            </>
          )}
        </div>

        <section className="mt-8 grid gap-4 md:grid-cols-2">
          <Field label="Track name *" value={trackName} onChange={setTrackName} placeholder="e.g. Tungsten Nights" />
          <Field label="Intended genre" value={genre} onChange={setGenre} placeholder="e.g. Lo-fi, Alt R&B" />
          <Field label="Language" value={language} onChange={setLanguage} placeholder="e.g. English" />
          <Field label="Mood / Theme" value={mood} onChange={setMood} placeholder="e.g. Nostalgic, late-night" />

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
              Lyrics or hook lines *
            </label>
            <textarea
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              rows={5}
              placeholder="Paste full lyrics, or at least the hook lines. Phase 1 analyzes what you wrote."
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
            <div className="mt-1 text-xs text-muted-foreground">
              Required — the AI will ask for these if missing.
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
              Artist intention
            </label>
            <textarea
              value={intention}
              onChange={(e) => setIntention(e.target.value)}
              rows={3}
              placeholder="What do you want this track to feel like?"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
        </section>

        {error && (
          <div className="mt-6 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-8 flex justify-end">
          <button
            onClick={startAnalysis}
            className="rounded-md bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Start analysis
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
      <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
      />
    </div>
  );
}
