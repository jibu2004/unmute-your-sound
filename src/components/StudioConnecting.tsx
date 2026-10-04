import { Logo } from "@/components/Logo";

/** Full-screen hardware-style loader shown while the sign-in handshake resolves. */
export function StudioConnecting({ label = "Connecting studio workspace…" }: { label?: string }) {
  return <div className="flex min-h-screen flex-col">
    <header className="mx-auto flex h-16 w-full max-w-7xl items-center px-6"><Logo /></header>
    <main className="flex flex-1 flex-col items-center justify-center px-6 text-center" role="status" aria-live="polite">
      <div className="flex h-12 items-end gap-1.5" aria-hidden>
        {[0, 1, 2, 3, 4].map(i => <span key={i} className="studio-eq-bar w-2 rounded-sm bg-accent-cyan" style={{ animationDelay: `${i * 0.12}s` }} />)}
      </div>
      <p className="mt-6 font-mono text-sm uppercase tracking-widest text-text-lcd">{label}</p>
      <p className="mt-2 font-mono text-[11px] uppercase text-text-muted-steel">Verifying your session</p>
    </main>
  </div>;
}
