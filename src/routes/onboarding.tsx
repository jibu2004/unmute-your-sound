import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/onboarding")({
  head: () => ({
    meta: [
      { title: "Quick setup — UNMUTE" },
      { name: "description", content: "Tell UNMUTE about your craft." },
      { property: "og:title", content: "Quick setup — UNMUTE" },
      { property: "og:description", content: "Tell UNMUTE about your craft." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Onboarding,
});

const ROLES = ["Producer", "Singer", "DJ", "Songwriter", "Beatmaker", "Other"];
const GENRES = ["Hip-Hop", "Pop", "Electronic", "R&B", "Indie", "Lo-fi", "Afrobeats", "Other"];

function Onboarding() {
  const navigate = useNavigate();
  const [role, setRole] = useState<string | null>(null);
  const [genre, setGenre] = useState<string | null>(null);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-6">
        <Logo />
        <button
          onClick={() => navigate({ to: "/intro" })}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Skip
        </button>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-12 anim-fade-up">
        <div className="mb-2 text-xs uppercase tracking-[0.06em] text-muted-foreground">
          Step 1 of 1 · Optional
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Tell us about you</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Helps tailor your insights. You can change this later.
        </p>

        <section className="mt-10">
          <div className="text-sm font-medium">What do you create?</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {ROLES.map((r) => (
              <Chip key={r} active={role === r} onClick={() => setRole(r)}>{r}</Chip>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <div className="text-sm font-medium">Preferred genre</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {GENRES.map((g) => (
              <Chip key={g} active={genre === g} onClick={() => setGenre(g)}>{g}</Chip>
            ))}
          </div>
        </section>

        <div className="mt-12 flex items-center justify-between">
          <button
            onClick={() => navigate({ to: "/intro" })}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            Skip for now
          </button>
          <button
            onClick={() => navigate({ to: "/intro" })}
            className="group inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90"
          >
            Continue <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      </main>
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-4 py-1.5 text-sm transition ${
        active
          ? "border-primary bg-primary/15 text-primary"
          : "border-border bg-card text-foreground/80 hover:bg-accent"
      }`}
    >
      {children}
    </button>
  );
}
