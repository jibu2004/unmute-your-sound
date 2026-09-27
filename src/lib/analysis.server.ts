// Server-only AI analysis engine. Never import this from a component.
import type { FullAnalysis } from "./analysis-types";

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

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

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
  required: ["phase1", "hook", "audience", "platforms", "improvements", "consistency"],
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

async function callGateway(body: unknown, apiKey: string) {
  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    if (res.status === 429) throw new Error("Rate limit exceeded — please try again shortly.");
    if (res.status === 402) throw new Error("AI credits exhausted — add funds in Workspace > Usage.");
    const text = await res.text();
    console.error("AI gateway error", res.status, text);
    throw new Error(`AI gateway error (${res.status})`);
  }
  const json = await res.json();
  const args = json.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) throw new Error("AI returned no structured output");
  return typeof args === "string" ? JSON.parse(args) : args;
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
  const result = await callGateway(
    {
      model: "google/gemini-2.5-flash",
      messages: [
        {
          role: "system",
          content:
            "You are UNMUTE's listening engine. You analyze the actual audio provided and report only what you can hear. Never guess values you cannot perceive — approximate honestly and keep timestamps within the real duration of the recording.",
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Listen to this recording and report its musical and production characteristics. Energy must be an integer on a 0–100 scale, not a 0–1 fraction. It is a subjective AI estimate, not a measured acoustic fact.\n\n${contextBlock(track)}`,
            },
            { type: "input_audio", input_audio: { data, format } },
          ],
        },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "audio_metrics",
            description: "Report perceived musical and production metrics for the recording.",
            parameters: audioMetricsSchema,
          },
        },
      ],
      tool_choice: { type: "function", function: { name: "audio_metrics" } },
    },
    apiKey,
  );
  return result as AudioMetrics;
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

  const result = await callGateway(
    {
      model: "google/gemini-3-flash-preview",
      messages: [
        {
          role: "system",
          content: `You are UNMUTE, a music intelligence co-partner for independent producers.
Produce a complete six-phase analysis grounded strictly in the supplied audio measurements, lyrics, metadata and intention.
Never invent facts. Quoted hook lines must be verbatim from the lyrics when lyrics are supplied.
When no lyrics are supplied, describe the audible hook rather than inventing lyrics or quotes. When no genre is supplied, offer a genre reading without implying alignment to an artist-declared genre. Treat audience affinity, platform fit and scores as qualitative estimates, not measured reach; projectedReach must explicitly say "Not measured" rather than inventing numbers. Artist intention and release goals must not be inferred as facts if absent.
Hook timestamps must fall inside the real song sections listed. Be specific, concise, and useful — no filler.`,
        },
        {
          role: "user",
          content: `${contextBlock(track)}\n\n${audioBlock}\n\nReturn the full six-phase analysis.`,
        },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "full_analysis",
            description: "Return the full six-phase UNMUTE analysis.",
            parameters: analysisSchema,
          },
        },
      ],
      tool_choice: { type: "function", function: { name: "full_analysis" } },
    },
    apiKey,
  );
  return result as FullAnalysis;
}
