import { createFileRoute, Link } from "@tanstack/react-router";
import { AppHeader } from "@/components/AppHeader";
import { useReducedMotion, setReducedMotionPreference } from "@/hooks/use-reduced-motion";

export const Route = createFileRoute("/accessibility")({
  head: () => ({
    meta: [
      { title: "Accessibility statement — UNMUTE" },
      { name: "description", content: "How UNMUTE works toward WCAG 2.2 AA, keyboard shortcuts and known limits." },
      { property: "og:title", content: "Accessibility statement — UNMUTE" },
      { property: "og:description", content: "How UNMUTE works toward WCAG 2.2 AA, keyboard shortcuts and known limits." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AccessibilityPage,
});

function AccessibilityPage() {
  const reduced = useReducedMotion();
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-6 py-12 text-text-body">
        <h1 className="text-3xl font-display text-text-lcd">Accessibility statement</h1>
        <p className="mt-4">We aim for WCAG 2.2 Level AA. We have not had an independent audit, so we do not claim full conformance.</p>
        <h2 className="mt-8 text-xl text-text-lcd">Reduce motion</h2>
        <label className="mt-3 flex items-center gap-3">
          <input type="checkbox" checked={reduced} onChange={(e) => setReducedMotionPreference(e.target.checked)} className="h-5 w-5" />
          Turn off animations (follows your device setting by default)
        </label>
        <h2 className="mt-8 text-xl text-text-lcd">Player keyboard shortcuts</h2>
        <p className="mt-2">Focus the waveform, then:</p>
        <ul className="mt-2 list-disc space-y-1 pl-6">
          <li>Left / Right arrow: back or forward 5 seconds</li>
          <li>Shift + arrow: 15 seconds</li>
          <li>Page Up / Page Down: 30 seconds</li>
          <li>Home / End: start or end of the track</li>
          <li>Space: play or pause</li>
        </ul>
        <h2 className="mt-8 text-xl text-text-lcd">Known limits</h2>
        <ul className="mt-2 list-disc space-y-1 pl-6">
          <li>The waveform and charts are visual; their key numbers are also shown as text.</li>
          <li>The AI-written parts of reports may use music-production terms.</li>
          <li>Some older custom selectors may not yet support full arrow-key navigation.</li>
        </ul>
        <h2 className="mt-8 text-xl text-text-lcd">Feedback</h2>
        <p className="mt-2">Tell us about barriers at <a className="text-accent-cyan underline" href="mailto:accessibility@unmute.app">accessibility@unmute.app</a>.</p>
        <Link to="/" className="mt-8 inline-block text-accent-cyan underline">Back to home</Link>
      </main>
    </div>
  );
}
