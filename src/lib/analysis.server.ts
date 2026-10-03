// Server-only telemetry interpretation. Gemini receives only browser-measured JSON, never audio.
import { z } from "zod";
import type { FullAnalysis, InsightCard } from "./analysis-types";
import type { AudioMetrics } from "./audio-metrics";
export type { AudioMetrics } from "./audio-metrics";

export type AnalysisPayload = { analysis: FullAnalysis; audio: AudioMetrics | null };
export const MODELS = ["gemini-2.5-flash", "gemini-flash-lite-latest"] as const;

const text = z.string().trim().min(1).max(400);
const score = z.number().min(0).max(100);
const cardSchema = z.object({ metric: z.string().trim().min(1).max(60), cited_value: z.string().trim().min(1).max(40), observation: text, inference: text, action: text });
const PLATFORMS = ["Spotify", "TikTok", "SoundCloud", "Club / DJ sets", "YouTube", "Instagram Reels", "Apple Music"] as const;
const strategySchema = z.object({
  hook: z.object({ hook_potential: score, replay_potential: score, rationale: text }),
  audience: z.object({
    primary_listener: text, engagement_estimate: score,
    archetypes: z.array(z.object({ name: z.string().trim().min(1).max(60), setting: z.string().trim().min(1).max(60), affinity: score, description: text })).min(2).max(4),
  }),
  platforms: z.object({
    best_platform: z.enum(PLATFORMS), release_approach: text,
    ranking: z.array(z.object({ platform: z.enum(PLATFORMS), fit_score: score, reason: text })).min(3).max(5),
  }),
  release: z.object({ release_cadence: text, upload_frequency: text, retention_strategy: text, growth_insight: text }),
});
const reportSchema = z.object({ cards: z.array(cardSchema).min(1).max(6), summary: text, strategy: strategySchema });
const S = { type: "string" }, N = { type: "number" };
const cardJson = {
  type: "object",
  properties: { metric: S, cited_value: S, observation: S, inference: S, action: S },
  required: ["metric", "cited_value", "observation", "inference", "action"],
};
const obj = (props: Record<string, unknown>) => ({ type: "object", properties: props, required: Object.keys(props) });
const platformEnum = { type: "string", enum: [...PLATFORMS] };
const strategyJson = obj({
  hook: obj({ hook_potential: N, replay_potential: N, rationale: S }),
  audience: obj({ primary_listener: S, engagement_estimate: N, archetypes: { type: "array", items: obj({ name: S, setting: S, affinity: N, description: S }) } }),
  platforms: obj({ best_platform: platformEnum, release_approach: S, ranking: { type: "array", items: obj({ platform: platformEnum, fit_score: N, reason: S }) } }),
  release: obj({ release_cadence: S, upload_frequency: S, retention_strategy: S, growth_insight: S }),
});
const responseSchema = obj({ cards: { type: "array", items: cardJson }, summary: S, strategy: strategyJson });

const SYSTEM = `You are UNMUTE, an experienced mix engineer and streaming strategist for bedroom producers.
You receive ONLY a JSON telemetry payload measured in the browser. You never hear the audio.

PART A — "cards" (strictly grounded acoustic facts):
Every card = Observation (a measured fact quoted from the payload) + Inference (likely listener/streaming impact, phrased as likelihood) + Action (a concrete DAW-level fix or check).
- "metric" must be an exact payload key with a non-null value; "cited_value" must quote that value exactly with its unit.
- Never invent or estimate decibels, LUFS, frequencies, BPM, keys, timestamps or any number not in the payload. Do not mention frequency ranges.
- Low tempo_confidence_pct (<30) or key_confidence_pct (<30) means the estimate is uncertain: say so and suggest the producer verify it.
- Null metrics are unmeasured: never discuss them as known.
- energy_lift_seconds is the biggest energy rise, NOT a confirmed hook; you may only say it "could" be a hook/drop moment.
- Spectrum percentages are shares of total spectral power in sub (20–60 Hz), bass (60–250 Hz), mid (250 Hz–4 kHz) and high (4–20 kHz); you may name those band ranges.
- Use the artist-declared genre, vocal presence and goal (if given) to judge whether measured tempo, loudness and spectrum suit that genre's norms. Never claim to know lyrics or instruments.

PART B — "strategy" (AI strategic estimates, derived from the energy/loudness profile and pacing):
- hook: score hook_potential and replay_potential 0–100 from hook_candidate_start_seconds (earlier is better for streaming), hook_repetition_pct (how strongly that harmonic section recurs — higher = more replay value) and how strongly the primary energy lift lands (earlier, bigger lifts score higher) and how dense/loud the master is. Explain in rationale referencing the energy lift timing.
- audience: 2–4 listener archetypes with a listening setting (e.g. gym, late-night drive, club, study) suited to this dynamic/energy profile; engagement_estimate 0–100.
- platforms: rank 3–5 platforms (prefer TikTok, Spotify, SoundCloud, Club / DJ sets) by how the loudness, dynamics and how fast the energy arrives fit each platform's norms (short-form needs early impact; streaming normalizes loudness around -14 LUFS; clubs favor dense, loud masters).
- release: concrete rollout cadence (week-by-week), upload frequency, retention strategy and growth insight tailored to this profile.
- Strategy is guidance, not a forecast: no stream counts, follower numbers or money. Only numbers allowed: the 0–100 scores, payload values, and simple counts of days/weeks/posts.
- Make strategy specific to THIS track: reference its measured tempo, key, loudness and energy-lift timing, and the declared genre/goal. Avoid advice that would apply to any song.
- Never claim to know lyrics or instruments.
Return strict JSON only.`;

export type TrackContext = {
  title: string;
  artistName?: string | null;
  genre?: string | null;
  targetAudience?: string | null;
  targetPlatforms?: string[] | null;
  releaseGoal?: string | null;
  referenceTracks?: string | null;
  lyrics?: string | null;
  artistIntention?: string | null;
  durationSeconds?: number | null;
};

function timeLabel(sec: number) {
  const value = Math.max(0, Math.floor(sec));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

export async function callGemini(apiKey: string, prompt: string): Promise<{ value: unknown; model: string; status: number }> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema },
  });
  let response: Response | undefined;
  let model: string = MODELS[0];
  for (const candidate of MODELS) {
    model = candidate;
    for (let attempt = 0; attempt < 2; attempt++) {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${candidate}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body,
      });
      if (response.status !== 429 && response.status !== 503) break;
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 1000));
    }
    if (response?.ok) break;
  }
  if (!response) throw new Error("Gemini analysis unavailable. Please retry.");
  if (!response.ok) {
    const code = response.status; // never log the URL: it carries the key
    if (code === 401 || code === 403) throw new Error("Gemini access failed. Check the saved API key and permissions.");
    if (code === 429 || code === 503) throw new Error("Gemini is busy right now. Your recording is safe; please retry shortly.");
    throw new Error(`Gemini analysis unavailable (${code}). Your recording is safe.`);
  }
  const json = await response.json();
  const out = json.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("");
  if (!out) throw new Error("Gemini returned no interpretation. Please retry.");
  try { return { value: JSON.parse(out), model, status: response.status }; }
  catch { throw new Error("Gemini returned invalid JSON. Please retry."); }
}

export type Telemetry = Record<string, number | null>;

export function buildTelemetry(audio: AudioMetrics): Telemetry {
  return {
    duration_seconds: Math.round(audio.durationSeconds * 10) / 10,
    integrated_lufs: audio.integratedLufs,
    true_peak_dbtp: audio.truePeakDbtp,
    sample_peak_dbfs: audio.samplePeakDbfs,
    crest_factor_db: audio.crestFactorDb,
    loudness_range_lu: audio.loudnessRangeLu,
    energy_lift_seconds: audio.energyLiftSec,
    hook_candidate_start_seconds: audio.hookStartSec ?? null,
    hook_candidate_end_seconds: audio.hookEndSec ?? null,
    hook_repetition_pct: audio.hookRepetitionPct ?? null,
    tempo_bpm: audio.bpm,
    tempo_confidence_pct: audio.tempoConfidence ?? null,
    key_confidence_pct: audio.keyConfidence ?? null,
    signal_energy_index: audio.energy,
    spectrum_sub_pct: audio.spectrum?.subPct ?? null,
    spectrum_bass_pct: audio.spectrum?.bassPct ?? null,
    spectrum_mid_pct: audio.spectrum?.midPct ?? null,
    spectrum_high_pct: audio.spectrum?.highPct ?? null,
  };
}

/** Grounding check: keep only cards whose numbers all come from the payload. */
export function groundCards(cards: InsightCard[], telemetry: Telemetry): InsightCard[] {
  const allowed = Object.values(telemetry).filter((v): v is number => v !== null);
  const known = (n: number) => allowed.some(v => Math.abs(Math.abs(v) - Math.abs(n)) < 0.051 || Math.abs(Math.round(v) - n) === 0);
  const timeOk = (m: string, s: string) => known(Number(m) * 60 + Number(s));
  return cards.filter(card => {
    if (telemetry[card.metric] === undefined || telemetry[card.metric] === null) return false;
    const all = `${card.cited_value} ${card.observation} ${card.inference} ${card.action}`;
    for (const t of all.matchAll(/(\d+):(\d{2})/g)) if (!timeOk(t[1], t[2])) return false;
    const stripped = all.replace(/\d+:\d{2}/g, " ");
    const nums = [...stripped.matchAll(/-?\d+(?:\.\d+)?/g)].map(m => Number(m[0]));
    return nums.every(n => known(n) || (Number.isInteger(n) && Math.abs(n) <= 4)); // allow small step counts (e.g. "1–2 dB")
  });
}

export function telemetryPrompt(telemetry: Telemetry, title?: string, ctx?: Partial<TrackContext>, audio?: AudioMetrics | null) {
  const lines = [
    title ? `Track title (identifier only): ${title}` : "",
    audio?.musicalKey ? `Measured key: ${audio.musicalKey} (scale: ${audio.scale ?? "unknown"})` : "Measured key: unmeasured",
    audio?.mood ? `Rule-based mood tag (from measured mode/tempo/energy): ${audio.mood}` : "",
    `Vocal presence: ${audio?.vocalPresence ?? "Not declared"}`,
    ctx?.genre ? `Artist-declared genre: ${ctx.genre}` : "Genre: not declared",
    ctx?.releaseGoal ? `Artist primary goal: ${ctx.releaseGoal}` : "",
    ctx?.targetAudience ? `Target audience: ${ctx.targetAudience}` : "",
    ctx?.artistIntention ? `Artist intention: ${ctx.artistIntention}` : "",
    ctx?.referenceTracks ? `Reference tracks: ${ctx.referenceTracks}` : "",
  ].filter(Boolean).join("\n");
  return `${lines}\nTelemetry JSON (null = unmeasured):\n${JSON.stringify(telemetry, null, 2)}\nReturn 4–6 cards, each citing one different non-null metric (prefer tempo, spectrum, loudness, true peak, dynamics), plus a one-sentence summary that mentions the measured tempo and key when available.`;
}

export async function interpretTrack(apiKey: string, track: TrackContext, audio: AudioMetrics | null): Promise<{ report: FullAnalysis; model: string }> {
  if (!audio?.sections.length) throw new Error("Audio measurements are unavailable. Please process this track again.");
  const telemetry = buildTelemetry(audio);
  const { value, model } = await callGemini(apiKey, telemetryPrompt(telemetry, track.title, track, audio));
  const parsed = reportSchema.safeParse(value);
  if (!parsed.success) throw new Error("Gemini returned an incomplete report. Please retry.");
  const cards = groundCards(parsed.data.cards, telemetry);
  if (!cards.length) throw new Error("Gemini's answer cited numbers we did not measure, so it was rejected. Please retry.");
  const summary = parsed.data.summary.replace(/-?\d+(?:\.\d+)?/g, m => (groundCards([{ metric: "duration_seconds", cited_value: "", observation: m, inference: "x", action: "x" }], telemetry).length ? m : "—"));

  const first = audio.sections[0];
  const liftStart = audio.hookStartSec ?? audio.energyLiftSec ?? first.startSec;
  const liftEnd = audio.hookEndSec ?? Math.min(audio.durationSeconds, liftStart + 15);
  const lead = cards[0];
  const byMetric = (k: string) => cards.find(c => c.metric === k);
  const loud = byMetric("integrated_lufs") ?? byMetric("true_peak_dbtp") ?? lead;
  const dyn = byMetric("crest_factor_db") ?? byMetric("loudness_range_lu") ?? lead;
  const lift = byMetric("energy_lift_seconds");
  const st = parsed.data.strategy;
  const r = (n: number) => Math.round(n);
  const ranking = [...st.platforms.ranking].sort((a, b) => b.fit_score - a.fit_score);
  const line = (c: InsightCard) => `${c.observation} ${c.inference}`;
  const genreNote = track.genre
    ? `Artist-declared genre: ${track.genre}. Measured ${audio.bpm != null ? `${Math.round(audio.bpm)} BPM` : "tempo unavailable"}${audio.musicalKey ? `, ${audio.musicalKey}` : ""}.`
    : "Genre isn't inferred from audio — add it under Refine analysis.";

  return { model, report: {
    source: "signal-only",
    cards,
    telemetry: {
      release_score: r((st.hook.hook_potential + st.audience.engagement_estimate + (ranking[0]?.fit_score ?? 0)) / 3),
      critical_flag: { timestamp: timeLabel(liftStart), headline: `${lead.cited_value} — ${lead.metric.replace(/_/g, " ")}`, tactical_action: lead.action },
      platform_fit: { platform: st.platforms.best_platform, hook_window: `${timeLabel(liftStart)}–${timeLabel(liftEnd)}`, rationale: ranking[0]?.reason ?? st.platforms.release_approach },
    },
    phase1: {
      theme: summary,
      genreReading: { aligned: false, verdict: genreNote },
      lyricsInsight: { tone: genreNote, subject: genreNote, message: genreNote, hooks: [] },
      moodSignature: audio.mood ? audio.mood.split(" · ") : [],
      producerNote: `${line(loud)} ${loud === dyn ? "" : line(dyn)}`.trim(),
    },
    hook: {
      hookLine: audio.hookStartSec != null ? `Most-repeated harmonic section at ${timeLabel(liftStart)} (${audio.hookRepetitionPct ?? "--"}% repetition match)` : audio.energyLiftSec !== null ? `Energy lift at ${audio.energyLiftSec}s (AI-scored hook candidate)` : "Strongest level segment (AI-scored hook candidate)",
      startSec: liftStart, endSec: liftEnd, hookScore: r(st.hook.hook_potential), replayPotential: r(st.hook.replay_potential),
      reason: st.hook.rationale + (lift ? ` ${line(lift)}` : ""),
    },
    audience: {
      primaryListener: st.audience.primary_listener,
      engagementPrediction: r(st.audience.engagement_estimate),
      clusters: st.audience.archetypes.map(a => ({ name: a.name, ageRange: a.setting, affinity: r(a.affinity), description: a.description })),
    },
    platforms: {
      bestPlatform: st.platforms.best_platform,
      releaseStrategy: st.platforms.release_approach,
      fits: ranking.map(p => ({ platform: p.platform, score: r(p.fit_score), reason: p.reason, projectedReach: "AI estimate" })),
    },
    improvements: cards.map(c => ({
      area: (c.metric === "energy_lift_seconds" ? "Arrangement" : c.metric === "tempo_bpm" ? "Pacing" : c.metric.startsWith("spectrum_") ? "Frequency balance" : "Mix balance") as "Arrangement" | "Pacing" | "Mix balance" | "Frequency balance",
      suggestion: `[${c.cited_value}] ${c.action}`, priority: (c === lead ? "high" : "medium") as "high" | "medium",
    })),
    consistency: { uploadFrequency: st.release.upload_frequency, retentionTip: st.release.retention_strategy, releaseCadence: st.release.release_cadence, growthInsight: st.release.growth_insight },
    signal: { dynamics: line(dyn), loudness: line(loud), timing: lift ? line(lift) : st.hook.rationale, structure: summary },
  } };
}
