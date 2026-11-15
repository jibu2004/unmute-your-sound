import { useEffect, useRef, useState } from "react";
import { Bot, ChevronRight, ChevronLeft, Send, Check, X } from "lucide-react";
import type { AudioMetrics } from "@/lib/audio-metrics";
import { DAWS, CHECKLISTS, QUICK, answer, activeFlags, recipe, type MentorDaw, type MentorMode, type MentorPhase } from "@/lib/studio-mentor";

type Msg = { from: "me" | "mentor"; text: string };
const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };

export function StudioMentor({ phase, audio, trackId }: { phase: MentorPhase; audio: AudioMetrics | null; trackId: string }) {
  const [open, setOpen] = useState(true);
  const [daw, setDaw] = useState<MentorDaw>("Ableton Live");
  const [mode, setMode] = useState<MentorMode>("mentor");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const key = `unmute-mentor:${trackId}`;

  useEffect(() => {
    setDaw(load("unmute-mentor:daw", "Ableton Live")); setMode(load("unmute-mentor:mode", "mentor"));
    setOpen(load("unmute-mentor:open", window.innerWidth >= 1280));
    setMsgs(load(`${key}:msgs`, [])); setDone(load(`${key}:done`, {}));
  }, [key]);
  useEffect(() => { localStorage.setItem("unmute-mentor:daw", JSON.stringify(daw)); }, [daw]);
  useEffect(() => { localStorage.setItem("unmute-mentor:mode", JSON.stringify(mode)); }, [mode]);
  useEffect(() => { localStorage.setItem("unmute-mentor:open", JSON.stringify(open)); }, [open]);
  useEffect(() => { localStorage.setItem(`${key}:msgs`, JSON.stringify(msgs.slice(-40))); end.current?.scrollIntoView({ block: "end" }); }, [msgs, key]);
  useEffect(() => { localStorage.setItem(`${key}:done`, JSON.stringify(done)); }, [done, key]);

  const ask = (text: string) => { if (!text.trim()) return; setMsgs((m) => [...m, { from: "me", text }, { from: "mentor", text: answer(text, { a: audio, daw, mode }) }]); setQ(""); };
  const flags = activeFlags(audio);

  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} aria-label="Open Studio Mentor"
      className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-sm border border-accent-cyan/40 bg-surface-panel px-3 py-3 text-sm text-text-lcd shadow-lg xl:bottom-auto xl:top-1/2 xl:h-40 xl:w-12 xl:flex-col xl:justify-center xl:px-0">
      <Bot className="h-5 w-5 text-accent-cyan" /><span className="xl:[writing-mode:vertical-rl]">Mentor</span>
    </button>
  );

  return (
    <aside aria-label="Studio Mentor" className="fixed inset-x-0 bottom-0 z-40 flex max-h-[75vh] flex-col border-t border-surface-border bg-surface-panel shadow-2xl xl:inset-x-auto xl:right-0 xl:top-16 xl:max-h-none xl:w-[340px] xl:border-l xl:border-t-0">
      <header className="flex items-center justify-between border-b border-surface-border px-4 py-3">
        <div className="flex items-center gap-2"><Bot className="h-5 w-5 text-accent-cyan" /><span className="font-mono text-xs uppercase tracking-wider text-text-lcd">Studio Mentor</span></div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Collapse Studio Mentor" className="text-text-muted-steel hover:text-text-lcd">
          <X className="h-4 w-4 xl:hidden" /><ChevronRight className="hidden h-4 w-4 xl:block" />
        </button>
      </header>
      <div className="flex gap-2 border-b border-surface-border px-4 py-2">
        <select value={daw} onChange={(e) => setDaw(e.target.value as MentorDaw)} aria-label="Your DAW" className="flex-1 rounded-sm border border-surface-border bg-surface-base px-2 py-1 text-xs text-text-lcd">
          {DAWS.map((d) => <option key={d}>{d}</option>)}
        </select>
        <div className="flex rounded-sm border border-surface-border text-xs">
          {(["mentor", "pro"] as const).map((m) => <button key={m} type="button" onClick={() => setMode(m)} className={`px-2 py-1 capitalize ${mode === m ? "bg-accent-cyan/15 text-accent-cyan" : "text-text-muted-steel"}`}>{m}</button>)}
        </div>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 text-sm">
        <section>
          <div className="mb-2 font-mono text-[11px] uppercase text-text-muted-steel">This phase</div>
          <ul className="space-y-1">
            {CHECKLISTS[phase].map((c) => { const k = `${phase}:${c}`; return (
              <li key={k}><button type="button" onClick={() => setDone((d) => ({ ...d, [k]: !d[k] }))} className="flex w-full items-start gap-2 text-left text-text-lcd">
                <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${done[k] ? "border-accent-cyan bg-accent-cyan/20" : "border-surface-border"}`}>{done[k] && <Check className="h-3 w-3 text-accent-cyan" />}</span>
                <span className={done[k] ? "text-text-muted-steel line-through" : ""}>{c}</span></button></li>); })}
          </ul>
        </section>
        {(phase === "improvements" || phase === "processing") && (
          <section>
            <div className="mb-2 font-mono text-[11px] uppercase text-text-muted-steel">Measured issues · {daw}</div>
            {flags.length === 0 ? <p className="text-text-muted-steel">All mix checks pass.</p> : flags.map((f) => { const r = recipe(f, daw, audio); return (
              <button key={f} type="button" onClick={() => ask(`Show the recipe for ${r.title}`)} className="mb-1 flex w-full items-center justify-between rounded-sm border border-accent-amber/30 bg-accent-amber/5 px-2 py-1.5 text-left text-xs text-text-lcd">
                {r.title}<ChevronLeft className="h-3 w-3 rotate-180 text-accent-amber" /></button>); })}
          </section>
        )}
        <section className="space-y-2">
          {msgs.map((m, i) => (
            <div key={i} className={`whitespace-pre-line rounded-sm px-3 py-2 ${m.from === "me" ? "ml-6 bg-accent-cyan/10 text-text-lcd" : "mr-6 border border-surface-border bg-surface-base text-text-lcd"}`}>{m.text}</div>
          ))}
          <div ref={end} />
        </section>
      </div>
      <div className="border-t border-surface-border px-4 py-3">
        <div className="mb-2 flex flex-wrap gap-1">
          {QUICK[phase].map((x) => <button key={x} type="button" onClick={() => ask(x)} className="rounded-sm border border-surface-border px-2 py-1 text-[11px] text-text-muted-steel hover:border-accent-cyan/40 hover:text-text-lcd">{x}</button>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about your mix…" aria-label="Ask Studio Mentor" className="flex-1 rounded-sm border border-surface-border bg-surface-base px-2 py-1.5 text-sm text-text-lcd placeholder:text-text-muted-steel" />
          <button type="submit" aria-label="Send" className="rounded-sm bg-accent-cyan px-2 text-surface-base"><Send className="h-4 w-4" /></button>
        </form>
      </div>
    </aside>
  );
}
