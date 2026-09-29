// Server-only AI analysis engine. Never import this from a component.
import type { FullAnalysis } from "./analysis-types";
import { z } from "zod";

export type AudioMetrics = {
  bpm: number;
  musicalKey: string;
  energy: number;
  loudnessImpression: string;
  vocalPresence: string;
  instrumentation: string[];
  productionNotes: string;
  sections: { label: string; startSec: number; endSec: number; note: string }[];
};

export type AnalysisPayload = { analysis: FullAnalysis; audio: AudioMetrics | null };

const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent";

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

const audioValidation = z.object({
  bpm: z.number().finite(), musicalKey: z.string(), energy: z.number().int().min(0).max(100),
  loudnessImpression: z.string(), vocalPresence: z.string(), instrumentation: z.array(z.string()),
  productionNotes: z.string(), sections: z.array(z.object({
    label: z.string(), startSec: z.number().finite().nonnegative(), endSec: z.number().finite().positive(), note: z.string(),
  })).min(1),
});

const audioMetricsSchema = {
  type: "object",
  properties: {
    bpm: { type: "number" },
    musicalKey: { type: "string" },
    energy: { type: "integer", minimum: 0, maximum: 100, description: "Whole-number subjective energy estimate from 0 (very calm) to 100 (very intense). Never return a fractional 0–1 scale." },
    loudnessImpression: { type: "string" },
    vocalPresence: { type: "string" },
    instrumentation: { type: "array", items: { type: "string" } },
    productionNotes: { type: "string" },
    sections: {
      type: "array",
      minItems: 3,
      maxItems: 8,
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          startSec: { type: "number" },
          endSec: { type: "number" },
          note: { type: "string" },
        },
        required: ["label", "startSec", "endSec", "note"],
      },
    },
  },
  required: [
    "bpm",
    "musicalKey",
    "energy",
    "loudnessImpression",
    "vocalPresence",
    "instrumentation",
    "productionNotes",
    "sections",
  ],
};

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
${t.lyrics?.trim() || "(not provided — derive lyrical reading from the audio itself)"}
"""`;
}

async function callGemini(parts: Array<Record<string, unknown>>, apiKey: string, system: string, schema: object) {
  let res: Response | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch(GEMINI, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", responseSchema: geminiSchema(schema) },
    }),
    });
    if (res.status !== 503 && res.status !== 429) break;
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
  }
  if (!res) throw new Error("Gemini analysis unavailable. Please retry.");
  if (!res.ok) {
    const providerError = await res.json().catch(() => null) as { error?: { message?: string; status?: string } } | null;
    console.error("Gemini request failed", res.status, providerError?.error?.status, providerError?.error?.message?.slice(0, 700));
    if (res.status === 429) throw new Error("Gemini rate limit reached. Please retry shortly.");
    if (res.status === 400) throw new Error("Gemini could not process this recording. Try a different MP3, WAV or M4A file.");
    if (res.status === 401 || res.status === 403) throw new Error("Gemini access failed. Check the saved API key and its permissions.");
    if (res.status === 503) throw new Error("Gemini is busy right now. Your report is unchanged; please retry shortly.");
    throw new Error(`Gemini analysis unavailable (${res.status}). Please retry.`);
  }
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("");
  if (!text) throw new Error("Gemini returned no structured analysis. Please retry.");
  try { return JSON.parse(text); }
  catch { throw new Error("Gemini returned an invalid report. Please retry."); }
}

function audioFormat(mime: string | null, filename: string | null): string {
  const m = (mime || "").toLowerCase();
  if (m.includes("wav")) return "wav";
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "m4a";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  const ext = (filename || "").split(".").pop()?.toLowerCase();
  if (ext === "wav" || ext === "mp3" || ext === "m4a") return ext;
  return "mp3";
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Stage 1: listen to the audio and extract musical/production metrics. */
export async function listenToAudio(
  apiKey: string,
  audio: { buffer: ArrayBuffer; mimeType: string | null; filename: string | null },
  track: TrackContext,
): Promise<AudioMetrics> {
  const data = toBase64(audio.buffer);
  const format = audioFormat(audio.mimeType, audio.filename);
  const result = await callGemini([
    { text: `Listen to this recording and report its musical and production characteristics. Energy must be an integer on a 0–100 scale, not a 0–1 fraction. It is a subjective AI estimate, not a measured acoustic fact. Never provide LUFS, true peak, measured transients, or measured drops. Keep sections within the known duration.\n\n${contextBlock(track)}` },
    { inlineData: { mimeType: format === "mp3" ? "audio/mpeg" : format === "wav" ? "audio/wav" : "audio/mp4", data } },
  ], apiKey, "You are UNMUTE's listening engine. Analyze the actual audio. Never invent acoustic measurements. Return only JSON matching the schema.", audioMetricsSchema);
  const parsed = audioValidation.parse(result);
  const sections = parsed.sections.filter((s) => s.endSec > s.startSec && (track.durationSeconds == null || s.endSec <= track.durationSeconds + 1));
  if (!sections.length) throw new Error("Gemini returned no valid song sections. Please retry.");
  return { ...parsed, sections };
}

/** Stage 2: full six-phase strategic analysis, grounded in audio metrics + metadata. */
export async function interpretTrack(
  apiKey: string,
  track: TrackContext,
  audio: AudioMetrics | null,
): Promise<FullAnalysis> {
  const audioBlock = audio
    ? `AI-inferred from listening to the actual audio (not independently DSP-measured):
BPM: ${audio.bpm}
Key: ${audio.musicalKey}
Energy (0-100): ${audio.energy}
Loudness impression: ${audio.loudnessImpression}
Vocal presence: ${audio.vocalPresence}
Instrumentation: ${audio.instrumentation.join(", ")}
Production notes: ${audio.productionNotes}
Sections: ${audio.sections.map((s) => `${s.label} ${Math.round(s.startSec)}–${Math.round(s.endSec)}s (${s.note})`).join(" | ")}`
    : "Audio could not be analyzed for this run — ground everything in the lyrics and metadata, and do not state acoustic facts you cannot support.";

  const result = await callGemini([
    { text: `${contextBlock(track)}\n\n${audioBlock}\n\nReturn the full six-phase analysis and Pit Wall telemetry. For telemetry.critical_flag.timestamp, use ONLY one of these already inferred section transition times: ${audio?.sections.map((s) => timeLabel(s.startSec)).join(", ") || "none"}. Use m:ss. This is an arrangement attention point, not a detected dip or clipping event. The hook window must match the hook startSec and endSec, expressed as m:ss–m:ss. release_score is a subjective AI readiness assessment from 0 to 100, never a measured outcome. Give a surgical mix/arrangement action at that timestamp and a practical release action for the chosen platform; include actions in improvements and strategy.\n\nReturn strict JSON only.` },
  ], apiKey, `You are UNMUTE Pit Wall Telemetry, a music intelligence co-partner for independent producers.
Produce a complete six-phase analysis grounded strictly in the AI-inferred listening profile, lyrics, metadata and intention. No acoustic DSP measurements are supplied.
Never invent facts. Quoted hook lines must be verbatim from the lyrics when lyrics are supplied.
When no lyrics are supplied, describe the audible hook rather than inventing lyrics or quotes. When no genre is supplied, offer a genre reading without implying alignment to an artist-declared genre. Treat audience affinity, platform fit and scores as qualitative estimates, not measured reach; projectedReach must explicitly say "Not measured" rather than inventing numbers. Artist intention and release goals must not be inferred as facts if absent.
 Hook timestamps must fall inside the real song sections listed. Never claim a detected energy drop or transient without measured DSP data. Give surgical, actionable mixing and tactical release steps, not generic filler. Never hallucinate numbers. Return only JSON matching the schema.`, analysisSchema);
  const validated = fullReportSchema.safeParse(result);
  if (!validated.success) throw new Error("Gemini returned an incomplete report. Please retry.");
  const report = validated.data;
  const telemetry = report.telemetry;
  const hook = report.hook;
  if (!Number.isFinite(hook?.startSec) || !Number.isFinite(hook?.endSec) || hook.startSec < 0 || hook.endSec <= hook.startSec || (track.durationSeconds != null && hook.endSec > track.durationSeconds + 1)) {
    throw new Error("Gemini returned a hook outside this recording. Please retry.");
  }
  if (!audio?.sections.length) throw new Error("No verified arrangement sections were available for this report. Please retry audio analysis.");
  const flagTime = parseTime(telemetry.critical_flag.timestamp);
  if (flagTime == null || !audio?.sections.some((s) => Math.abs(s.startSec - flagTime) <= 1)) {
    throw new Error("Gemini returned an unverified attention timestamp. Please retry.");
  }
  // The authoritative window is the validated hook timestamp, not freeform model text.
  report.telemetry = { ...telemetry, platform_fit: { ...telemetry.platform_fit, hook_window: `${timeLabel(hook.startSec)}–${timeLabel(hook.endSec)}` } };
  return report;
}
