import { createFileRoute, Link } from "@tanstack/react-router";
import { Upload, Waves, Users, Target, ArrowRight, Clock } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

export const Route = createFileRoute("/home")({
  head: () => ({
    meta: [
      { title: "Home — UNMUTE" },
      { name: "description", content: "Upload a track to begin your music intelligence analysis." },
    ],
  }),
  component: Home,
});

const RECENT = [
  { title: "Midnight Drive", genre: "Lo-fi · 84 BPM", score: 88, time: "2h ago" },
  { title: "Neon Pulse", genre: "Electronic · 124 BPM", score: 76, time: "Yesterday" },
];

function Home() {
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <section className="anim-fade-up">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Studio</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">
            Welcome back. Ready to <span className="text-primary">unmute</span> your next track?
          </h1>
        </section>

        {/* Upload CTA hero */}
        <section className="mt-8 glass-card rounded-2xl p-8 anim-fade-up">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h2 className="text-xl font-semibold">Upload a track</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                MP3 or WAV. Analysis starts the moment your file lands.
              </p>
            </div>
            <Link
              to="/upload"
              className="group inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90"
            >
              <Upload className="h-4 w-4" />
              New analysis
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </section>

        {/* Feature cards */}
        <section className="mt-6 grid gap-4 md:grid-cols-3">
          <FeatureCard
            icon={Waves}
            tone="highlight"
            title="Hook Finder"
            text="Detects the emotional spike that makes listeners stay."
          />
          <FeatureCard
            icon={Users}
            tone="insight"
            title="Audience Insights"
            text="Maps your sound to listener profiles & demographics."
          />
          <FeatureCard
            icon={Target}
            tone="primary"
            title="Platform Fit"
            text="Recommends Spotify, Reels, YouTube — where you'll resonate."
          />
        </section>

        {/* Recent */}
        <section className="mt-10">
          <div className="mb-3 flex items-end justify-between">
            <h2 className="text-lg font-semibold">Recent analysis</h2>
            <Link to="/history" className="text-sm text-muted-foreground hover:text-foreground">
              View all
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {RECENT.map((t) => (
              <div key={t.title} className="glass-card flex items-center gap-4 rounded-xl p-4">
                <div className="flex h-12 w-12 flex-none items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/20">
                  <Waves className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{t.title}</div>
                  <div className="text-xs text-muted-foreground">{t.genre}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-lg font-semibold text-highlight">{t.score}</div>
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {t.time}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function FeatureCard({
  icon: Icon,
  title,
  text,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
  tone: "primary" | "insight" | "highlight";
}) {
  const color =
    tone === "primary"
      ? "text-primary bg-primary/10 ring-primary/20"
      : tone === "insight"
        ? "text-insight bg-insight/10 ring-insight/20"
        : "text-highlight bg-highlight/10 ring-highlight/20";
  return (
    <div className="glass-card rounded-xl p-6 transition-transform hover:-translate-y-0.5">
      <div className={`inline-flex h-10 w-10 items-center justify-center rounded-lg ring-1 ${color}`}>
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
