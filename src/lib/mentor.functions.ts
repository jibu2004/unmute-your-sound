import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const PHASES = ["processing", "hook", "audience", "platforms", "improvements", "consistency"] as const;

const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("set_primary_hook"), start: z.number().min(0), end: z.number().min(0), label: z.string().max(120) }),
  z.object({ type: z.literal("go_to_phase"), phase: z.enum(PHASES), label: z.string().max(120) }),
  z.object({ type: z.literal("set_daw"), daw: z.enum(["Ableton Live", "FL Studio", "Logic Pro", "Pro Tools", "Other"]), label: z.string().max(120) }),
  z.object({ type: z.literal("tick_checklist"), item: z.string().max(200), label: z.string().max(120) }),
]);
export type MentorAction = z.infer<typeof Action>;

/**
 * Studio Mentor agent: answers from the track's measured context and may
 * PROPOSE actions. Nothing is applied server-side; the browser shows an
 * Apply button and the user confirms.
 */
export const mentorChat = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) })).min(1).max(40),
    context: z.object({
      phase: z.enum(PHASES), daw: z.string().max(40), mode: z.enum(["mentor", "pro"]),
      durationSeconds: z.number().nullable(), checklist: z.array(z.string().max(200)).max(10),
      facts: z.string().max(6000),
    }),
  }).parse(d))
  .handler(async ({ data }) => {
    const apiKey = process.env["AI_API_KEY"];
    if (!apiKey) return { ok: false as const, error: "The mentor isn't available right now." };
    const c = data.context;
    const system = `You are Studio Mentor, the audio-engineering tutor and co-pilot inside UNMUTE, helping an independent producer understand their own track.
Style: ${c.mode === "pro" ? "concise technical, exact Hz/Q/dB" : "plain, warm, beginner-friendly"}. User DAW: ${c.daw}. Current screen phase: ${c.phase}.

TEACHING (whenever the user asks what a term/number means or why the system shows it):
1. Define it accurately using industry standards (ITU-R BS.1770 / EBU R128 for LUFS and true peak, AES streaming loudness guidance). Give one simple real-world analogy.
2. Connect it to THIS track: quote the exact measured value from MEASURED FACTS and say what that value means for how the song sounds and how it will behave on streaming platforms.
3. Say whether it is fine or worth fixing, and why, so the producer feels confident.
Accuracy rules (answers must match what any expert or other AI would say):
- Reference facts: Spotify/YouTube/Tidal normalise to about -14 LUFS integrated, Apple Music about -16 LUFS; louder tracks are turned down, not penalised otherwise. Streaming delivery: keep true peak at or below -1 dBTP. Crest factor = peak-to-RMS ratio in dB; higher = more transient punch, lower = denser/more compressed. Phase correlation +1 = mono-compatible, near 0 or negative = cancellation risk in mono. Masking = two sounds competing in the same frequency range.
- Only use numbers present in MEASURED FACTS. If a value isn't measured, say "UNMUTE didn't measure that" — never estimate or invent it. Note LUFS is an estimate from browser analysis when relevant.
- Explain normalisation maths precisely (e.g. -8 LUFS on Spotify is turned down ~6 dB). Don't overstate: no fake certainty, no hype.
- Measured values are facts; genre/audience/hook judgements are AI assessments — label them so.

ACTIONS: When the user asks you to do something, or you suggest a concrete change, propose it as an action and ask "Want me to apply this?". The user clicks Apply; never claim it's done.
Available actions:
- set_primary_hook {start,end seconds, 3–30s long, within track duration ${c.durationSeconds ?? "unknown"}}
- go_to_phase {phase: ${PHASES.join("|")}}
- set_daw {daw}
- tick_checklist {item exactly one of: ${JSON.stringify(c.checklist)}}
You cannot edit the audio file or the user's DAW; for mix fixes give a step-by-step recipe for ${c.daw}.
Reply in markdown, under 220 words. Return JSON {reply, actions}.
MEASURED FACTS:
${c.facts}`;
    const contents = data.messages.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] }));
    const schema = {
      type: "OBJECT", required: ["reply", "actions"],
      properties: {
        reply: { type: "STRING" },
        actions: { type: "ARRAY", items: { type: "OBJECT", required: ["type", "label"], properties: {
          type: { type: "STRING", enum: ["set_primary_hook", "go_to_phase", "set_daw", "tick_checklist"] },
          label: { type: "STRING" }, start: { type: "NUMBER" }, end: { type: "NUMBER" },
          phase: { type: "STRING" }, daw: { type: "STRING" }, item: { type: "STRING" },
        } } },
      },
    };
    for (const model of ["gemini-2.5-flash", "gemini-flash-lite-latest"]) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents,
            generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema: schema } }),
        });
        if (!r.ok) continue;
        const j = await r.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const raw = JSON.parse(j.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}") as { reply?: string; actions?: unknown[] };
        const dur = c.durationSeconds ?? Infinity;
        const actions = (raw.actions ?? []).flatMap((a) => { const p = Action.safeParse(a); return p.success ? [p.data] : []; })
          .filter((a) => a.type !== "set_primary_hook" || (a.end > a.start + 2.9 && a.end - a.start <= 30 && a.end <= dur + 0.5))
          .filter((a) => a.type !== "tick_checklist" || c.checklist.includes(a.item))
          .slice(0, 3);
        return { ok: true as const, reply: String(raw.reply ?? "").slice(0, 3000), actions };
      } catch { /* try next model */ }
    }
    return { ok: false as const, error: "The mentor couldn't answer just now. Try again." };
  });
