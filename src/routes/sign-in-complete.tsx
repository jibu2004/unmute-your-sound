import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { StudioConnecting } from "@/components/StudioConnecting";
import { signedInDestination } from "@/lib/sign-in-flow";

export const Route = createFileRoute("/sign-in-complete")({
  head: () => ({ meta: [
    { title: "Finishing sign in — UNMUTE" },
    { name: "description", content: "Securely finishing your UNMUTE sign in." },
    { property: "og:title", content: "Finishing sign in — UNMUTE" },
    { property: "og:description", content: "Securely finishing your UNMUTE sign in." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AuthCallback,
});

function AuthCallback() {
  const navigate = useNavigate();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function complete() {
      try {
        // The auth client finishes processing OAuth codes and email links during initialization.
        const destination = await signedInDestination();
        if (!active) return;
        if (!destination) throw new Error("Your sign-in link could not be confirmed. Please try again.");
        await router.invalidate();
        if (active) await navigate({ to: destination, replace: true });
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not finish sign in.");
      }
    }
    void complete();
    return () => { active = false; };
  }, [navigate, router]);

  if (!error) return <StudioConnecting />;
  return <div className="flex min-h-screen flex-col">
    <header className="mx-auto flex h-16 w-full max-w-7xl items-center px-6"><Logo /></header>
    <main id="main" tabIndex={-1} className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-semibold">Sign in could not be completed</h1>
      <p role="alert" className="mt-3 max-w-md text-sm text-destructive">{error}</p><a href="/auth" className="mt-6 text-sm text-primary underline">Try signing in again</a>
    </main>
  </div>;
}
