import { useEffect, useRef, useState } from "react";
import { Radio, Square, X } from "lucide-react";
import { startTabCapture, tabCaptureSupported, MAX_CAPTURE_SECONDS, type TabCapture } from "@/lib/tab-audio-capture";

/** "Listen to BandLab / tab": records another tab's audio and hands a WAV to the normal upload flow. */
export function TabCaptureButton({ onFile }: { onFile: (f: File) => void }) {
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
  const [secs, setSecs] = useState(0);
  const [lvl, setLvl] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const cap = useRef<TabCapture | null>(null);
  useEffect(() => { setSupported(tabCaptureSupported()); return () => cap.current?.cancel(); }, []);

  useEffect(() => {
    if (state !== "rec") return;
    const t0 = Date.now(); let raf = 0;
    const tick = () => {
      const s = (Date.now() - t0) / 1000; setSecs(s); setLvl(cap.current?.level() ?? 0);
      if (s >= MAX_CAPTURE_SECONDS) { void finish(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  async function start() {
    setErr(null);
    try { cap.current = await startTabCapture(() => void finish()); setState("rec"); }
    catch (e) { setErr(e instanceof Error && e.name !== "NotAllowedError" ? e.message : "Tab sharing was cancelled."); }
  }
  async function finish() {
    const c = cap.current; if (!c) return; cap.current = null; setState("busy");
    try { onFile(await c.stop()); } catch (e) { setErr(e instanceof Error ? e.message : "Capture failed."); }
    setState("idle");
  }
  function cancel() { cap.current?.cancel(); cap.current = null; setState("idle"); }

  if (!supported) return <p className="mt-3 text-xs text-text-muted-steel">Listening to a browser tab needs desktop Chrome or Edge.</p>;
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return (
    <div className="mt-3 rounded-sm border border-surface-border bg-surface-panel p-4">
      {state === "rec" ? (
        <div className="flex flex-wrap items-center gap-3" role="status" aria-live="polite">
          <span className="h-2.5 w-2.5 rounded-full bg-accent-amber" aria-hidden />
          <span className="font-mono text-sm text-text-lcd">Listening {fmt(secs)} / {fmt(MAX_CAPTURE_SECONDS)}</span>
          <div className="h-2 flex-1 min-w-24 overflow-hidden rounded-sm bg-surface-base" aria-hidden>
            <div className="h-full bg-accent-cyan transition-[width] duration-75" style={{ width: `${Math.min(100, lvl * 100)}%` }} />
          </div>
          <button type="button" onClick={() => void finish()} className="inline-flex items-center gap-1.5 rounded-sm bg-accent-cyan px-3 py-1.5 text-xs font-semibold text-surface-base"><Square className="h-3 w-3" />Done · use this</button>
          <button type="button" onClick={cancel} aria-label="Cancel listening" className="text-text-muted-steel hover:text-text-lcd"><X className="h-4 w-4" /></button>
          <p className="w-full text-xs text-text-muted-steel">Press play in your BandLab tab now. {lvl < 0.005 && secs > 3 ? "No sound yet — is the track playing?" : ""}</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={state === "busy"} onClick={() => void start()} className="inline-flex items-center gap-2 rounded-sm border border-accent-cyan/50 px-3 py-2 text-sm text-accent-cyan hover:bg-accent-cyan/10 disabled:opacity-50">
            <Radio className="h-4 w-4" />{state === "busy" ? "Preparing recording…" : "Listen to BandLab / a tab"}
          </button>
          <span className="text-xs text-text-muted-steel">Pick the tab, tick “Share tab audio”, then press play there (up to {Math.round(MAX_CAPTURE_SECONDS)} s).</span>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-xs text-destructive">{err}</p>}
    </div>
  );
}
