import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { Upload as UploadIcon, FileMusic, X } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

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
  const [genre, setGenre] = useState("");
  const [language, setLanguage] = useState("");
  const [mood, setMood] = useState("");
  const [lyrics, setLyrics] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(f: File | null | undefined) {
    if (!f) return;
    setFile(f);
    // Auto-trigger analysis after brief settle
    setTimeout(() => {
      navigate({
        to: "/analyzing",
        search: { name: f.name, genre, mood },
      });
    }, 600);
  }

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="anim-fade-up">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">New analysis</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Upload your track</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Analysis begins automatically once your file lands.
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          onClick={() => inputRef.current?.click()}
          className={`mt-8 cursor-pointer rounded-2xl border-2 border-dashed p-12 text-center transition ${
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
                <div className="text-xs text-muted-foreground">Starting analysis…</div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setFile(null);
                }}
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

        <section className="mt-8 grid gap-3 md:grid-cols-2">
          <Input label="Genre (optional)" value={genre} onChange={setGenre} placeholder="e.g. Lo-fi" />
          <Input label="Language (optional)" value={language} onChange={setLanguage} placeholder="e.g. English" />
          <Input label="Mood / Theme (optional)" value={mood} onChange={setMood} placeholder="e.g. Nostalgic" />
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs uppercase tracking-wider text-muted-foreground">
              Lyrics (optional)
            </label>
            <textarea
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              rows={4}
              placeholder="Paste lyrics here for deeper analysis…"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
        </section>
      </main>
    </div>
  );
}

function Input({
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
