import type { AudioMetrics } from "./audio-metrics";
import type { VerifiedFlags } from "./mir-dsp";

export type MentorDaw = "Ableton Live" | "FL Studio" | "Logic Pro" | "Pro Tools" | "Other";
export const DAWS: MentorDaw[] = ["Ableton Live", "FL Studio", "Logic Pro", "Pro Tools", "Other"];
export type MentorMode = "mentor" | "pro";
export type MentorPhase = "processing" | "hook" | "audience" | "platforms" | "improvements" | "consistency";
export type FlagKey = keyof VerifiedFlags;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const TOOLS: Record<MentorDaw, { eq: string; limiter: string; comp: string; util: string }> = {
  "Ableton Live": { eq: "EQ Eight", limiter: "Limiter", comp: "Glue Compressor", util: "Utility (Bass Mono)" },
  "FL Studio": { eq: "Fruity Parametric EQ 2", limiter: "Fruity Limiter", comp: "Fruity Compressor", util: "Fruity Stereo Shaper" },
  "Logic Pro": { eq: "Channel EQ", limiter: "Adaptive Limiter", comp: "Compressor (VCA)", util: "Direction Mixer" },
  "Pro Tools": { eq: "EQ3 7-Band", limiter: "Maxim", comp: "Dyn3 Compressor", util: "Pro Multiband / mono sub bus" },
  Other: { eq: "your stock parametric EQ", limiter: "a true-peak limiter", comp: "a bus compressor", util: "a stereo-width tool" },
};

export function recipe(flag: FlagKey, daw: MentorDaw, a: AudioMetrics | null): { title: string; steps: string[]; plain: string } {
  const t = TOOLS[daw];
  const ev = a?.mir?.peak_and_hook_events;
  const dna = a?.mir?.global_track_dna;
  switch (flag) {
    case "clipping_risk": return { title: "Clipping risk", plain: "Your loudest moments hit the ceiling. Turn the master down a touch before the limiter.",
      steps: [`Measured true peak: ${ev?.true_peak_dbtp ?? "--"} dBTP (target ≤ −1.0).`, `Pull master pre-limiter gain down ~1–2 dB.`, `${t.limiter}: ceiling −1.0 dBTP, true-peak/oversampling ON.`, "Re-export and re-check the peak."] };
    case "low_mid_mud": return { title: "Low-mid build-up", plain: "The 250–500 Hz area is heavier than the bass, so the mix sounds cloudy.",
      steps: [`Median low-mid vs bass: +${dna ? (dna.spectral_bands_median_db.low_mid_250_500 - dna.spectral_bands_median_db.bass_60_250).toFixed(1) : "--"} dB.`, `${t.eq} on the busiest pad/guitar bus: bell 350 Hz, Q 1.2, −2 to −3 dB.`, "A/B at matched loudness."] };
    case "over_compressed": return { title: "Over-compressed", plain: "There's very little difference between loud and soft — the track can feel tiring.",
      steps: [`Median crest factor: ${dna?.median_crest_factor_db ?? "--"} dB (target ≥ 6.5).`, `${t.comp} / ${t.limiter}: back off 2–3 dB of gain reduction.`, "Slow the attack so transients pass through."] };
    case "sub_phase_issue": return { title: "Sub phase / width", plain: "The deep bass is spread in stereo, so it can vanish on phones and clubs.",
      steps: [`Sub stereo correlation: ${dna?.sub_stereo_correlation ?? "--"} (target ≥ 0.7).`, `${t.util}: mono everything below ~120 Hz.`, "Check in mono that the kick and bass stay solid."] };
    case "lead_masking_at_hook": return { title: "Lead masking at hook", plain: "At the hook the 1.2–3.5 kHz area jumps up and can bury the lead.",
      steps: [`Hook ${ev ? `${fmt(ev.hook_window[0])}–${fmt(ev.hook_window[1])}` : ""}: lead-band surge +${ev?.lead_band_surge_db ?? "--"} dB.`, `${t.eq} on competing instruments: bell 2.2 kHz, Q 2, −2.5 dB (automate only during the hook).`, "Solo/unsolo the lead to confirm it reads clearly."] };
  }
}

export function activeFlags(a: AudioMetrics | null): FlagKey[] {
  const f = a?.mir?.verified_flags;
  return f ? (Object.keys(f) as FlagKey[]).filter((k) => f[k]) : [];
}

export const CHECKLISTS: Record<MentorPhase, string[]> = {
  processing: ["Check the measured BPM and key match your session", "Play the timeline and confirm section labels", "Review every red/amber mix check"],
  hook: ["Audition Candidate A (detected hook)", "Try your own hook window as Candidate B", "Set the primary hook"],
  audience: ["Read who this track suits and why", "Note one listener group to target first"],
  platforms: ["Pick the platform with the best fit", "Plan a short clip from the hook window"],
  improvements: ["Audition each fix A/B", "Copy the recipe into your DAW", "Re-export and re-analyse"],
  consistency: ["Set a release date ≥ 21 days out", "Download the production brief", "Send the brief to your mix engineer"],
};

export const QUICK: Record<MentorPhase, string[]> = {
  processing: ["Is my track release-ready?", "What does LUFS mean?", "Why is BPM half/double?"],
  hook: ["Where is my hook?", "How long should a hook clip be?"],
  audience: ["How is the audience decided?"],
  platforms: ["Which platform first?"],
  improvements: ["What should I fix first?", "Show the recipe for my DAW"],
  consistency: ["What do I send my engineer?"],
};

export function answer(q: string, ctx: { a: AudioMetrics | null; daw: MentorDaw; mode: MentorMode }): string {
  const s = q.toLowerCase();
  const { a, daw, mode } = ctx;
  const flags = activeFlags(a);
  const ev = a?.mir?.peak_and_hook_events;
  if (/ready|pass|release/.test(s)) return flags.length ? `Not yet — ${flags.length} measured issue(s): ${flags.map((f) => recipe(f, daw, a).title).join(", ")}. Start with ${recipe(flags[0], daw, a).title}.` : "Every measured mix check passes. It's release-ready on the technical side.";
  if (/fix first|recipe|eq|daw|fix/.test(s)) {
    if (!flags.length) return "Nothing measured needs fixing — all checks pass.";
    const r = recipe(flags[0], daw, a);
    return mode === "pro" ? `${r.title} (${daw}):\n• ${r.steps.join("\n• ")}` : `${r.plain}\n\nIn ${daw}: ${r.steps.slice(1).join(" ")}`;
  }
  if (/lufs|loud/.test(s)) return `LUFS measures perceived loudness. Yours: ${a?.integratedLufs ?? "--"} LUFS. Streaming services turn tracks to around −14, so louder isn't always better.`;
  if (/bpm|tempo|half|double/.test(s)) return `Measured ${a?.bpm ?? "--"} BPM. Tempo detectors can lock to half or double time — if your session is twice/half this, both are the same groove.`;
  if (/hook/.test(s)) return ev ? `Detected hook window: ${fmt(ev.hook_window[0])}–${fmt(ev.hook_window[1])} (15 s, chosen from energy surge + presence). Use that for short clips.` : "No hook window was measured for this track.";
  if (/audience/.test(s)) return "Audience is read from the track's median sound (tempo, mode, energy, tone) — never from one loud moment.";
  if (/platform/.test(s)) return "Start where your strongest fit score is and lead with the hook window as the clip.";
  if (/engineer|send|brief/.test(s)) return "Send the production brief from Phase 6 plus your stems. It lists measured numbers and the fixes to apply.";
  return "I answer from your measured report. Try one of the quick questions, or ask about loudness, tempo, hook, fixes or release.";
}
