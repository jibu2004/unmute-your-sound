import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  BookText,
  Music,
  Mic2,
  Activity,
  KeyRound,
  Volume2,
  Clock4,
  Sparkles,
  Users,
  Youtube,
  Music2,
  Instagram,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Quote,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { Phase1Result } from "@/server/analyze.functions";

type StoredPhase1 = {
  input: { trackName: string; genre?: string; language?: string; mood?: string; intention?: string };
  result: Phase1Result;
};

export const Route = createFileRoute("/insights")({
  head: () => ({
    meta: [
      { title: "Insights — UNMUTE" },
      { name: "description", content: "Your track's full intelligence report." },
    ],
  }),
  component: Insights,
});

function Insights() {
  // Progressive reveal of phases
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const ts = [800, 1700, 2600].map((d, i) =>
      setTimeout(() => setPhase(i + 1), d),
    );
    return () => ts.forEach(clearTimeout);
  }, []);

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="anim-fade-up">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Analysis complete</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">
            Your track, <span className="text-gradient-insight">unmuted</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            A guided walkthrough — emotional, technical, and strategic.
          </p>
        </div>

        {/* Phase 1 */}
        {phase >= 1 && (
          <Section
            tone="insight"
            phase="Phase 1"
            title="Understanding"
            subtitle="What your track is saying."
          >
            <div className="grid gap-4 md:grid-cols-3">
              <PhaseCard tone="insight" icon={Sparkles} label="Theme" value="Nostalgia & late-night reflection" />
              <PhaseCard tone="insight" icon={Music} label="Genre" value="Lo-fi · Alt R&B" />
              <PhaseCard tone="insight" icon={BookText} label="Lyrics interpretation" value="Themes of memory, distance, and quiet hope." />
            </div>
          </Section>
        )}

        {/* Phase 2 */}
        {phase >= 2 && (
          <Section
            tone="neutral"
            phase="Phase 2"
            title="Technical Analysis"
            subtitle="Under the hood."
          >
            <div className="grid gap-4 md:grid-cols-4">
              <DataCell icon={Activity} label="BPM" value="84" />
              <DataCell icon={KeyRound} label="Key" value="A min" />
              <DataCell icon={Volume2} label="LUFS" value="-9.2" />
              <DataCell icon={Clock4} label="Time signature" value="4/4" />
            </div>
          </Section>
        )}

        {/* Phase 3 */}
        {phase >= 3 && (
          <Section
            tone="highlight"
            phase="Phase 3"
            title="Impact & Strategy"
            subtitle="Where this track will land."
          >
            {/* Hook */}
            <div className="glass-card rounded-2xl p-6">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold">Hook detected</div>
                  <div className="text-xs text-muted-foreground">00:42 — 00:58 · highest emotional spike</div>
                </div>
                <div className="rounded-full bg-highlight/15 px-3 py-1 font-mono text-sm text-highlight">
                  86% potential
                </div>
              </div>
              <HookWaveform />
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="glass-card rounded-2xl p-6">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <Users className="h-4 w-4 text-insight" />
                  Audience segments
                </div>
                <div className="space-y-3">
                  <Segment label="18–24 · Urban listeners" pct={62} />
                  <Segment label="25–34 · Late-night moods" pct={48} />
                  <Segment label="Studying / focus playlists" pct={37} />
                </div>
              </div>

              <div className="glass-card rounded-2xl p-6">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Platform compatibility
                </div>
                <div className="space-y-3">
                  <Platform icon={Music2} name="Spotify" pct={88} />
                  <Platform icon={Youtube} name="YouTube" pct={71} />
                  <Platform icon={Instagram} name="Reels / TikTok" pct={64} />
                </div>
              </div>
            </div>

            {/* Marketing */}
            <div className="mt-4 glass-card rounded-2xl p-6">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <Mic2 className="h-4 w-4 text-primary" />
                Marketing suggestions
              </div>
              <ul className="grid gap-2 text-sm text-muted-foreground md:grid-cols-2">
                <li className="rounded-lg border border-border bg-surface/40 p-3">
                  Use the 00:42 hook as a 15-sec Reel teaser — high replay rate likely.
                </li>
                <li className="rounded-lg border border-border bg-surface/40 p-3">
                  Pitch to "lo-fi study" and "late night" Spotify editorial playlists.
                </li>
                <li className="rounded-lg border border-border bg-surface/40 p-3">
                  Visual mood: warm tungsten, film grain, slow motion — matches sonic palette.
                </li>
                <li className="rounded-lg border border-border bg-surface/40 p-3">
                  Release window: Thursday evening for streaming + reels overlap.
                </li>
              </ul>
            </div>

            <div className="mt-8 flex items-center justify-between">
              <Link to="/history" className="text-sm text-muted-foreground hover:text-foreground">
                ← Back to history
              </Link>
              <Link
                to="/upload"
                className="group inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Analyze another track
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </Section>
        )}
      </main>
    </div>
  );
}

function Section({
  phase,
  title,
  subtitle,
  tone,
  children,
}: {
  phase: string;
  title: string;
  subtitle: string;
  tone: "insight" | "neutral" | "highlight";
  children: React.ReactNode;
}) {
  const chip =
    tone === "insight"
      ? "bg-insight/15 text-insight"
      : tone === "highlight"
        ? "bg-highlight/15 text-highlight"
        : "bg-muted text-muted-foreground";
  return (
    <section className="mt-10 anim-fade-up">
      <div className="mb-4 flex items-center gap-3">
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider ${chip}`}>
          {phase}
        </span>
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        <span className="text-sm text-muted-foreground">— {subtitle}</span>
      </div>
      {children}
    </section>
  );
}

function PhaseCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  tone: "insight";
}) {
  return (
    <div className="glass-card rounded-xl p-5">
      <div className={`inline-flex h-9 w-9 items-center justify-center rounded-lg bg-${tone}/10 ring-1 ring-${tone}/20 text-${tone}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="mt-3 text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-base font-medium">{value}</div>
    </div>
  );
}

function DataCell({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="glass-card rounded-xl p-5">
      <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <div className="mt-2 font-mono text-3xl font-semibold tracking-tight">{value}</div>
    </div>
  );
}

function HookWaveform() {
  return (
    <div className="flex h-24 items-end gap-[3px]">
      {Array.from({ length: 80 }).map((_, i) => {
        const inHook = i >= 28 && i <= 42;
        const h = 20 + Math.abs(Math.sin(i / 2.2) + Math.cos(i / 6)) * 70;
        return (
          <div
            key={i}
            className={`w-1 rounded-full ${inHook ? "bg-highlight" : "bg-muted-foreground/30"}`}
            style={{ height: `${Math.min(100, h)}%` }}
          />
        );
      })}
    </div>
  );
}

function Segment({ label, pct }: { label: string; pct: number }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-foreground/80">{label}</span>
        <span className="font-mono text-muted-foreground">{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-insight" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Platform({
  icon: Icon,
  name,
  pct,
}: {
  icon: React.ComponentType<{ className?: string }>;
  name: string;
  pct: number;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="flex items-center gap-2 text-foreground/80">
          <Icon className="h-3.5 w-3.5" />
          {name}
        </span>
        <span className="font-mono text-muted-foreground">{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
