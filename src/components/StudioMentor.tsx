import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Send, Check, X, Guitar } from "lucide-react";
import { UnmuteLockup } from "@/components/brand/UnmuteLockup";
import { SoloArchitect } from "@/components/SoloArchitect";
import type { AudioMetrics } from "@/lib/audio-metrics";
import ReactMarkdown from "react-markdown";
import { useServerFn } from "@tanstack/react-start";
import { mentorChat, type MentorAction } from "@/lib/mentor.functions";
import { producerStore } from "@/lib/producer-store";
import { DAWS, CHECKLISTS, QUICK, answer, activeFlags, recipe, type MentorDaw, type MentorMode, type MentorPhase } from "@/lib/studio-mentor";

type Msg = { from: "me" | "mentor"; text: string; actions?: MentorAction[]; applied?: number[] };
const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function factsOf(a: AudioMetrics | null, flags: string[]): string {
  if (!a) return "No measurements available.";
  const m = a.mir; const ev = m?.peak_and_hook_events;
  const { mir: _m, ...rest } = a as AudioMetrics & Record<string, unknown>;
  const scalars = Object.fromEntries(Object.entries(rest).filter(([, v]) => v == null || typeof v !== "object"));
  return JSON.stringify({ ...scalars, track_dna: m?.global_track_dna, hook_window_seconds: ev?.hook_window, true_peak_dbtp: ev?.true_peak_dbtp,
    hook_surge_delta_db: ev?.hook_surge_delta_db, masking_alert_band: ev?.masking_alert_band, failed_mix_checks: flags,
    passed_mix_checks_note: "Any check not listed as failed passed its threshold (clipping TP>-1 dBTP, low-mid mud >2.5 dB over bass, over-compression crest<6.5 dB, sub phase corr<0.7, hook lead masking surge>4 dB)." }).slice(0, 5800);
}
const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };

export function StudioMentor({ phase, audio, trackId }: { phase: MentorPhase; audio: AudioMetrics | null; trackId: string }) {
  const [open, setOpen] = useState(false);
  const [daw, setDaw] = useState<MentorDaw>("Ableton Live");
  const [mode, setMode] = useState<MentorMode>("mentor");
  const [solo, setSolo] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const [unread, setUnread] = useState(false);
  const openRef = useRef(false); openRef.current = open;
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = ta.current; if (t) { t.style.height = "auto"; t.style.height = `${Math.min(t.scrollHeight, 140)}px`; } }, [q, open]);
  const end = useRef<HTMLDivElement>(null);
  const key = `unmute-mentor:${trackId}`;

  useEffect(() => {
    setDaw(load("unmute-mentor:daw", "Ableton Live")); setMode(load("unmute-mentor:mode", "mentor"));
    
    setMsgs(load(`${key}:msgs`, [])); setDone(load(`${key}:done`, {}));
  }, [key]);
  useEffect(() => { localStorage.setItem("unmute-mentor:daw", JSON.stringify(daw)); }, [daw]);
  useEffect(() => { localStorage.setItem("unmute-mentor:mode", JSON.stringify(mode)); }, [mode]);
    useEffect(() => { localStorage.setItem(`${key}:msgs`, JSON.stringify(msgs.slice(-40))); end.current?.scrollIntoView({ block: "end" }); }, [msgs, key]);
  useEffect(() => { localStorage.setItem(`${key}:done`, JSON.stringify(done)); }, [done, key]);

  const flags = Array.from(new Set(activeFlags(audio)));
  const chat = useServerFn(mentorChat);
  const [busy, setBusy] = useState(false);
  const ask = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: Msg[] = [...msgs, { from: "me", text }];
    setMsgs(next); setQ(""); setBusy(true);
    try {
      const r = await chat({ data: {
        messages: next.slice(-20).map((m) => ({ role: m.from === "me" ? "user" as const : "assistant" as const, text: m.text.slice(0, 4000) })),
        context: { phase, daw, mode, durationSeconds: audio?.durationSeconds ?? null, checklist: CHECKLISTS[phase], facts: factsOf(audio, flags) },
      } });
      setMsgs((m) => [...m, r.ok ? { from: "mentor", text: r.reply, actions: r.actions } : { from: "mentor", text: answer(text, { a: audio, daw, mode }) + `\n\n_(${r.error})_` }]);
    } catch {
      setMsgs((m) => [...m, { from: "mentor", text: answer(text, { a: audio, daw, mode }) }]);
    } finally { setBusy(false); if (!openRef.current) setUnread(true); }
  };
  const apply = (mi: number, ai: number, a: MentorAction) => {
    if (a.type === "set_primary_hook") {
      const p = { start: a.start, end: a.end, source: "B" as const, mode: "single" as const };
      producerStore.setItem(`unmute:primary-hook:${trackId}`, JSON.stringify(p));
      window.dispatchEvent(new CustomEvent("unmute:primary-hook", { detail: { trackId, ...p } }));
    } else if (a.type === "go_to_phase") window.dispatchEvent(new CustomEvent("unmute:go-phase", { detail: { phase: a.phase } }));
    else if (a.type === "set_daw") setDaw(a.daw);
    else setDone((d) => ({ ...d, [`${phase}:${a.item}`]: true }));
    setMsgs((m) => m.map((x, i) => i === mi ? { ...x, applied: [...(x.applied ?? []), ai] } : x));
  };

  const soloModal = solo ? <SoloArchitect audio={audio} trackId={trackId} onClose={() => setSolo(false)} /> : null;
  if (!open) return (<>{soloModal}
    <button type="button" onClick={() => { setOpen(true); setUnread(false); }} aria-label={unread ? "Open Studio Mentor, new reply" : "Open Studio Mentor"}
      className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-full border border-accent-cyan/40 bg-surface-panel px-4 py-3 text-sm font-medium text-text-lcd shadow-2xl transition-transform hover:scale-105">
      <span className="relative"><UnmuteLockup height={24} />{unread && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-accent-cyan ring-2 ring-surface-panel" />}</span><span>{unread ? "New reply" : "Ask Mentor"}</span>
    </button></>
  );

  return (<>{soloModal}
    <aside aria-label="Studio Mentor" ref={(el) => { if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>("textarea,input")?.focus(); }} role="dialog" aria-modal="true" onKeyDown={(e) => {
      if (e.key === "Tab") {
        const f = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select,a[href],[tabindex]:not([tabindex="-1"])')).filter((n) => n.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      if (e.key === "Escape") { setOpen(false); setTimeout(() => document.querySelector<HTMLElement>('[aria-label^="Open Studio Mentor"]')?.focus(), 0); } }} className="fixed inset-x-2 bottom-2 z-50 flex h-[75vh] flex-col overflow-hidden rounded-lg border border-surface-border bg-surface-panel shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[600px] sm:max-h-[calc(100vh-6rem)] sm:w-[380px]">
      <header className="flex items-center justify-between border-b border-surface-border px-4 py-3">
        <div className="flex items-center gap-2"><UnmuteLockup height={24} /><span className="font-mono text-xs uppercase tracking-wider text-text-lcd">Studio Mentor</span></div>
        <button type="button" onClick={() => setSolo(true)} className="ml-auto mr-3 inline-flex items-center gap-1 rounded-sm border border-accent-cyan/40 px-2 py-1 text-[11px] text-accent-cyan hover:bg-accent-cyan/10"><Guitar className="h-3.5 w-3.5" />Guitar part</button>
        <button type="button" onClick={() => { setOpen(false); setTimeout(() => document.querySelector<HTMLElement>('[aria-label^="Open Studio Mentor"]')?.focus(), 0); }} aria-label="Collapse Studio Mentor" className="text-text-muted-steel hover:text-text-lcd">
          <X className="h-4 w-4" />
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
            <div key={i} className={`rounded-sm px-3 py-2 ${m.from === "me" ? "ml-6 whitespace-pre-line bg-accent-cyan/10 text-text-lcd" : "mr-6 border border-surface-border bg-surface-base text-text-lcd"}`}>
              {m.from === "me" ? m.text : <div className="flex gap-2"><span className="shrink-0 pt-0.5"><UnmuteLockup height={20} /></span><div className="min-w-0 flex-1 break-words space-y-2 [&_li]:ml-4 [&_ol]:list-decimal [&_ul]:list-disc [&_strong]:text-accent-cyan"><ReactMarkdown>{m.text}</ReactMarkdown></div></div>}
              {m.actions?.length ? <div className="mt-2 space-y-1 border-t border-surface-border pt-2">
                {m.actions.map((a, ai) => { const did = m.applied?.includes(ai); return (
                  <div key={ai} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-text-muted-steel">{a.label}{a.type === "set_primary_hook" ? ` (${fmtT(a.start)}–${fmtT(a.end)})` : ""}</span>
                    <button type="button" disabled={did} onClick={() => apply(i, ai, a)} className={`shrink-0 rounded-sm px-2 py-1 font-medium ${did ? "text-accent-cyan" : "bg-accent-cyan text-surface-base"}`}>{did ? "Applied ✓" : "Apply"}</button>
                  </div>); })}
              </div> : null}
            </div>
          ))}
          {busy && <div aria-live="polite" className="mr-6 rounded-sm border border-surface-border bg-surface-base px-3 py-2 text-text-muted-steel">Thinking…</div>}
          <div ref={end} />
        </section>
      </div>
      <div className="border-t border-surface-border px-4 py-3">
        <div className="mb-2 flex flex-wrap gap-1">
          {QUICK[phase].map((x) => <button key={x} type="button" onClick={() => ask(x)} className="rounded-sm border border-surface-border px-2 py-1 text-[11px] text-text-muted-steel hover:border-accent-cyan/40 hover:text-text-lcd">{x}</button>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex items-end gap-2">
          <textarea ref={ta} rows={1} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(q); } }} placeholder="Ask what any number means, or tell me what to do…" aria-label="Ask Studio Mentor" className="flex-1 resize-none overflow-y-auto whitespace-pre-wrap break-words rounded-sm border border-surface-border bg-surface-base px-2 py-1.5 text-sm text-text-lcd placeholder:text-text-muted-steel" />
          <button type="submit" aria-label="Send" className="h-8 rounded-sm bg-accent-cyan px-2 text-surface-base"><Send className="h-4 w-4" /></button>
        </form>
      </div>
    </aside></>
  );
}
