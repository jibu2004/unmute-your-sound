import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Sparkles, Waves, Target, Users } from "lucide-react";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "UNMUTE — Music Intelligence Guidance System" },
      {
        name: "description",
        content:
          "AI-powered music intelligence for independent producers. Upload a track and unlock its true potential.",
      },
      { property: "og:title", content: "UNMUTE — Music Intelligence Guidance System" },
      { property: "og:description", content: "AI-powered music intelligence for independent producers. Upload a track and unlock its true potential." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Logo />
        <Link
          to="/auth"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Sign in
        </Link>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto max-w-7xl px-6 pt-16 pb-24 lg:pt-28">
        <div className="mx-auto max-w-3xl text-center anim-fade-up">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card/40 px-3 py-1 text-xs text-muted-foreground">
            <Sparkles className="h-3 w-3 text-insight" />
            Music Intelligence Guidance System
          </div>
          <h1 className="text-balance text-5xl font-semibold tracking-tight md:text-7xl">
            Explore your music's{" "}
            <span className="text-gradient-insight">true potential</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground">
            UNMUTE listens to your track and guides you through emotional,
            technical, and strategic insight — like a co-producer in the room.
          </p>
          <div className="mt-10 flex items-center justify-center gap-3">
            <Link
              to="/auth"
              className="group inline-flex items-center gap-2 rounded-md bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:bg-primary/90"
            >
              Get Started
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              to="/intro"
              search={{ mode: "demo" }}
              className="rounded-md border border-border px-6 py-3 text-sm text-foreground/80 hover:bg-accent"
            >
              Explore demo
            </Link>
          </div>
        </div>

        {/* Visual waveform mock */}
        <div className="relative mx-auto mt-20 max-w-4xl glass-card rounded-2xl p-8 anim-fade-up">
          <div className="flex h-40 items-end justify-center gap-1">
            {Array.from({ length: 64 }).map((_, i) => (
              <div
                key={i}
                className="w-1.5 rounded-full bg-primary/70 anim-bar"
                style={{
                  height: `${20 + Math.abs(Math.sin(i / 3)) * 80}%`,
                  animationDelay: `${i * 30}ms`,
                  animationDuration: `${800 + (i % 5) * 120}ms`,
                }}
              />
            ))}
          </div>
          <div className="mt-6 grid grid-cols-3 gap-4 border-t border-border pt-6 text-center">
            <Stat label="Hook potential" value="86%" tone="highlight" />
            <Stat label="Energy" value="High" tone="primary" />
            <Stat label="Best platform" value="Reels" tone="insight" />
          </div>
        </div>

        {/* Features */}
        <section className="mt-24 grid gap-4 md:grid-cols-3">
          <Feature
            icon={Waves}
            title="Hook Finder"
            text="Pinpoint the moment listeners stop scrolling."
            tone="highlight"
          />
          <Feature
            icon={Users}
            title="Audience Insights"
            text="Understand who connects with your sound."
            tone="insight"
          />
          <Feature
            icon={Target}
            title="Platform Fit"
            text="Know where to release for maximum reach."
            tone="primary"
          />
        </section>
      </main>

      <footer className="border-t border-border/60 py-8 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} UNMUTE
      </footer>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "primary" | "insight" | "highlight";
}) {
  const color =
    tone === "primary"
      ? "text-primary"
      : tone === "insight"
        ? "text-insight"
        : "text-highlight";
  return (
    <div>
      <div className={`font-mono text-2xl font-semibold ${color}`}>{value}</div>
      <div className="mt-1 text-xs uppercase tracking-[0.06em] text-muted-foreground">
        {label}
      </div>
    </div>
  );
}

function Feature({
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
      <h3 className="mt-4 text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
