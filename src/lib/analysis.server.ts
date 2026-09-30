// Server-only AI analysis engine. Never import this from a component.
import type { FullAnalysis } from "./analysis-types";
import { z } from "zod";
import type { AudioMetrics } from "./audio-metrics";
export type { AudioMetrics } from "./audio-metrics";

export type AnalysisPayload = { analysis: FullAnalysis; audio: AudioMetrics | null };

const MODELS = ["gemini-2.5-flash", "gemini-1.5-flash"] as const;

const telemetrySchema = z.object({
  release_score: z.number().finite().min(0).max(100),
  critical_flag: z.object({
    timestamp: z.string().min(1), headline: z.string().min(1), tactical_action: z.string().min(1),
  }),
  platform_fit: z.object({
    platform: z.string().min(1), hook_window: z.string().min(1), rationale: z.string().min(1),
  }),
});

const fullReportSchema = z.object({
  telemetry: telemetrySchema,
  phase1: z.object({
    theme: z.string(), genreReading: z.object({ aligned: z.boolean(), verdict: z.string() }),
    lyricsInsight: z.object({ tone: z.string(), subject: z.string(), message: z.string(), hooks: z.array(z.string()) }),
    moodSignature: z.array(z.string()), producerNote: z.string(),
  }),
  hook: z.object({ hookLine: z.string(), startSec: z.number().finite(), endSec: z.number().finite(), hookScore: z.number(), replayPotential: z.number(), reason: z.string() }),
  audience: z.object({ primaryListener: z.string(), engagementPrediction: z.number(), clusters: z.array(z.object({ name: z.string(), ageRange: z.string(), affinity: z.number(), description: z.string() })) }),
  platforms: z.object({ bestPlatform: z.string(), releaseStrategy: z.string(), fits: z.array(z.object({ platform: z.enum(["Spotify", "YouTube", "TikTok", "Instagram Reels", "SoundCloud", "Apple Music"]), score: z.number(), reason: z.string(), projectedReach: z.string() })) }),
  improvements: z.array(z.object({ area: z.enum(["Lyrical clarity", "Emotional consistency", "Arrangement", "Pacing", "Vocal delivery", "Mix balance"]), suggestion: z.string(), priority: z.enum(["low", "medium", "high"]) })),
  consistency: z.object({ uploadFrequency: z.string(), retentionTip: z.string(), releaseCadence: z.string(), growthInsight: z.string() }),
});

function timeLabel(sec: number) {
  const value = Math.max(0, Math.floor(sec));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

function parseTime(label: string): number | null {
  const match = /^(\d+):([0-5]\d)$/.exec(label.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

// Gemini's structured-output schema supports a smaller subset of JSON Schema;
// validate semantic bounds after generation instead of sending complex constraints.
function geminiSchema(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(geminiSchema);
  if (input && typeof input === "object") {
    return Object.fromEntries(Object.entries(input).filter(([key]) => !["minimum", "maximum", "minItems", "maxItems", "enum", "required"].includes(key)).map(([key, value]) => [key, geminiSchema(value)]));
  }
  return input;
}

const analysisSchema = {
  type: "object",
  properties: {
    telemetry: {
      type: "object",
      properties: {
        release_score: { type: "number" },
        critical_flag: { type: "object", properties: {
          timestamp: { type: "string" }, headline: { type: "string" }, tactical_action: { type: "string" },
        }, required: ["timestamp", "headline", "tactical_action"] },
        platform_fit: { type: "object", properties: {
          platform: { type: "string" }, hook_window: { type: "string" }, rationale: { type: "string" },
        }, required: ["platform", "hook_window", "rationale"] },
      },
      required: ["release_score", "critical_flag", "platform_fit"],
    },
    phase1: {
      type: "object",
      properties: {
        theme: { type: "string" },
        genreReading: {
          type: "object",
          properties: { aligned: { type: "boolean" }, verdict: { type: "string" } },
          required: ["aligned", "verdict"],
        },
        lyricsInsight: {
          type: "object",
          properties: {
            tone: { type: "string" },
            subject: { type: "string" },
            message: { type: "string" },
            hooks: { type: "array", items: { type: "string" } },
          },
          required: ["tone", "subject", "message", "hooks"],
        },
        moodSignature: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3 },
        producerNote: { type: "string" },
      },
      required: ["theme", "genreReading", "lyricsInsight", "moodSignature", "producerNote"],
    },
    hook: {
      type: "object",
      properties: {
        hookLine: { type: "string" },
        startSec: { type: "number" },
        endSec: { type: "number" },
        hookScore: { type: "number" },
        replayPotential: { type: "number" },
        reason: { type: "string" },
      },
      required: ["hookLine", "startSec", "endSec", "hookScore", "replayPotential", "reason"],
    },
    audience: {
      type: "object",
      properties: {
        primaryListener: { type: "string" },
        engagementPrediction: { type: "number" },
        clusters: {
          type: "array",
          minItems: 3,
          maxItems: 3,
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              ageRange: { type: "string" },
              affinity: { type: "number" },
              description: { type: "string" },
            },
            required: ["name", "ageRange", "affinity", "description"],
          },
        },
      },
      required: ["primaryListener", "engagementPrediction", "clusters"],
    },
    platforms: {
      type: "object",
      properties: {
        bestPlatform: { type: "string" },
        releaseStrategy: { type: "string" },
        fits: {
          type: "array",
          minItems: 4,
          maxItems: 4,
          items: {
            type: "object",
            properties: {
              platform: {
                type: "string",
                enum: ["Spotify", "YouTube", "TikTok", "Instagram Reels", "SoundCloud", "Apple Music"],
              },
              score: { type: "number" },
              reason: { type: "string" },
              projectedReach: { type: "string" },
            },
            required: ["platform", "score", "reason", "projectedReach"],
          },
        },
      },
      required: ["bestPlatform", "releaseStrategy", "fits"],
    },
    improvements: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      items: {
        type: "object",
        properties: {
          area: {
            type: "string",
            enum: [
              "Lyrical clarity",
              "Emotional consistency",
              "Arrangement",
              "Pacing",
              "Vocal delivery",
              "Mix balance",
            ],
          },
          suggestion: { type: "string" },
          priority: { type: "string", enum: ["low", "medium", "high"] },
        },
        required: ["area", "suggestion", "priority"],
      },
    },
    consistency: {
      type: "object",
      properties: {
        uploadFrequency: { type: "string" },
        retentionTip: { type: "string" },
        releaseCadence: { type: "string" },
        growthInsight: { type: "string" },
      },
      required: ["uploadFrequency", "retentionTip", "releaseCadence", "growthInsight"],
    },
  },
  required: ["telemetry", "phase1", "hook", "audience", "platforms", "improvements", "consistency"],
};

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

function contextBlock(t: TrackContext) {
  return `Track title: ${t.title}
Artist: ${t.artistName || "(not provided)"}
Intended genre: ${t.genre || "(not provided)"}
Target audience: ${t.targetAudience || "(not provided)"}
Target platforms: ${(t.targetPlatforms ?? []).join(", ") || "(not provided)"}
Release goal: ${t.releaseGoal || "(not provided)"}
Reference artists/tracks: ${t.referenceTracks || "(not provided)"}
Artist intention: ${t.artistIntention || "(not provided)"}
Known duration (seconds): ${t.durationSeconds ?? "(unknown)"}

Lyrics:
"""
${t.lyrics?.trim() || "(not provided — lyrical meaning cannot be assessed)"}
"""`;
}

async function callGemini(parts: Array<Record<string, unknown>>, apiKey: string, system: string, schema: object): Promise<{ value: unknown; model: string }> {
  const requestBody = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { responseMimeType: "application/json", responseSchema: geminiSchema(schema) },
  });
  let res: Response | undefined;
  let model: string = MODELS[0];
  for (const candidate of MODELS) {
    model = candidate;
    for (let attempt = 0; attempt < 2; attempt++) {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${candidate}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: requestBody,
      });
      if (res.status === 404 && candidate === MODELS[0]) break;
      if (res.status !== 503 && res.status !== 429) break;
      if (attempt < 1) {
        const retryAfter = Number(res.headers.get("Retry-After"));
        await new Promise((resolve) => setTimeout(resolve, Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 8000) : 1000));
      }
    }
    // Fallback only when the primary model is unavailable, not for rate limits or refusals.
    if (res?.status !== 404) break;
  }
  if (!res) throw new Error("Gemini analysis unavailable. Please retry.");
  if (!res.ok) {
    const providerError = await res.json().catch(() => null) as { error?: { message?: string; status?: string } } | null;
    console.error("Gemini request failed", res.status, providerError?.error?.status, providerError?.error?.message?.slice(0, 700));
    if (res.status === 429) throw new Error("Gemini rate limit reached. Please retry shortly.");
    if (res.status === 400) throw new Error("Gemini rejected this report request. Your audio is safe; please try again later.");
    if (res.status === 401 || res.status === 403) throw new Error("Gemini access failed. Check the saved API key and its permissions.");
    if (res.status === 503) throw new Error("Gemini is busy right now. Your report is unchanged; please retry shortly.");
    if (res.status === 404) throw new Error("Gemini 2.5 Flash and 1.5 Flash are unavailable for this API key. Your recording is safe, but analysis cannot finish with the requested models.");
    throw new Error(`Gemini analysis unavailable (${res.status}). Please retry.`);
  }
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("");
  if (!text) throw new Error("Gemini returned no structured analysis. Please retry.");
  try { return { value: JSON.parse(text), model }; }
  catch { throw new Error("Gemini returned an invalid report. Please retry."); }
}

/** Stage 2: full six-phase strategic analysis, grounded in audio metrics + metadata. */
export async function interpretTrack(
  apiKey: string,
  track: TrackContext,
  audio: AudioMetrics | null,
): Promise<{ report: FullAnalysis; model: string }> {
  if (!audio?.sections.length) throw new Error("Audio measurements are unavailable. Please process this track again.");
  const audioBlock = `Browser-derived signal summary (no audio was sent to Gemini):
Duration: ${audio.durationSeconds.toFixed(1)}s
Sample peak: ${audio.samplePeakDbfs} dBFS (not true peak)
Integrated loudness estimate: ${audio.integratedLufs === null ? "unavailable" : `${audio.integratedLufs} LUFS`}
BPM, key, mood, lyrics, vocal presence and instruments: not measured
Estimated level-change boundaries, not verified musical sections: ${audio.sections.map(s => `${s.label} ${Math.round(s.startSec)}–${Math.round(s.endSec)}s (${s.note})`).join(" | ")}`;

  const { value: result, model } = await callGemini([
    { text: `${contextBlock(track)}\n\n${audioBlock}\n\nReturn the full six-phase analysis and Pit Wall telemetry. For telemetry.critical_flag.timestamp, use ONLY one of these measured level segment start times: ${audio.sections.map((s) => timeLabel(s.startSec)).join(", ")}. Use m:ss. This is an AI-selected attention point from estimated level segments, not a confirmed musical transition or clipping event. The hook window must match the hook startSec and endSec, expressed as m:ss–m:ss. release_score is a subjective AI readiness assessment from 0 to 100, never a measured outcome. Give a surgical mix/arrangement action at that timestamp and a practical release action for the chosen platform; include actions in improvements and strategy.\n\nReturn strict JSON only.` },
  ], apiKey, `You are UNMUTE Pit Wall Telemetry, a music intelligence co-partner for independent producers.
Produce a complete six-phase analysis grounded strictly in the browser-measured sample peak, estimated loudness, level-change boundaries, supplied lyrics, metadata and intention. No recording bytes are supplied.
Never imply you heard the recording. Do not identify musical section names, genre, mood, instruments, vocals, BPM or key from level data alone. If lyrics are absent, say lyrical and genre readings are unknown. Quoted hook lines must be verbatim from the lyrics when lyrics are supplied.
When no lyrics are supplied, do not claim an audible hook; describe a candidate audition window based on an estimated level segment only. When no genre is supplied, say genre is unknown, not that it aligns with any declared genre. Treat audience affinity, platform fit and scores as qualitative speculative estimates, not measured reach; projectedReach must explicitly say "Not measured" rather than inventing numbers. Artist intention and release goals must not be inferred as facts if absent.
 Hook timestamps must fall inside the measured level segments listed. Never claim a detected energy drop or transient without measured DSP data. Give surgical, actionable mixing and tactical release steps, not generic filler. Never hallucinate numbers. Return only JSON matching the schema.`, analysisSchema);
  const validated = fullReportSchema.safeParse(result);
  if (!validated.success) throw new Error("Gemini returned an incomplete report. Please retry.");
  const report = validated.data;
  const telemetry = report.telemetry;
  const hook = report.hook;
  if (!Number.isFinite(hook?.startSec) || !Number.isFinite(hook?.endSec) || hook.startSec < 0 || hook.endSec <= hook.startSec || (track.durationSeconds != null && hook.endSec > track.durationSeconds + 1)) {
    throw new Error("Gemini returned a hook outside this recording. Please retry.");
  }
  if (!audio?.sections.length) throw new Error("No level-change segments were available for this report. Please process the track again.");
  const flagTime = parseTime(telemetry.critical_flag.timestamp);
  if (flagTime == null || !audio?.sections.some((s) => Math.abs(s.startSec - flagTime) <= 1)) {
    throw new Error("Gemini returned an unverified attention timestamp. Please retry.");
  }
  // The authoritative window is the validated hook timestamp, not freeform model text.
  report.telemetry = { ...telemetry, platform_fit: { ...telemetry.platform_fit, hook_window: `${timeLabel(hook.startSec)}–${timeLabel(hook.endSec)}` } };
  return { report, model };
}
