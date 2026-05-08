import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const InputSchema = z.object({
  trackName: z.string().min(1).max(200),
  genre: z.string().max(100).optional().default(""),
  language: z.string().max(80).optional().default(""),
  mood: z.string().max(200).optional().default(""),
  lyrics: z.string().min(10, "Please paste lyrics or hook lines (min 10 chars)").max(8000),
  intention: z.string().max(1000).optional().default(""),
});

export type Phase1Result = {
  theme: string;
  genreReading: { aligned: boolean; verdict: string };
  lyricsInsight: { tone: string; subject: string; message: string; hooks: string[] };
  moodSignature: string[];
  producerNote: string;
};

export type HookAnalysis = {
  hookLine: string;
  startSec: number;
  endSec: number;
  hookScore: number; // 0-100
  replayPotential: number; // 0-100
  reason: string;
};

export type AudienceCluster = {
  name: string;
  ageRange: string;
  affinity: number; // 0-100
  description: string;
};

export type AudienceAnalysis = {
  primaryListener: string;
  engagementPrediction: number; // 0-100
  clusters: AudienceCluster[];
};

export type PlatformFit = {
  platform: "Spotify" | "YouTube" | "TikTok" | "Instagram Reels" | "SoundCloud" | "Apple Music";
  score: number; // 0-100
  reason: string;
  projectedReach: string; // human label e.g. "10k–50k"
};

export type PlatformAnalysis = {
  bestPlatform: string;
  releaseStrategy: string;
  fits: PlatformFit[];
};

export type Improvement = {
  area: "Lyrical clarity" | "Emotional consistency" | "Arrangement" | "Pacing" | "Vocal delivery" | "Mix balance";
  suggestion: string;
  priority: "low" | "medium" | "high";
};

export type ConsistencyStrategy = {
  uploadFrequency: string;
  retentionTip: string;
  releaseCadence: string;
  growthInsight: string;
};

export type FullAnalysis = {
  phase1: Phase1Result;
  hook: HookAnalysis;
  audience: AudienceAnalysis;
  platforms: PlatformAnalysis;
  improvements: Improvement[];
  consistency: ConsistencyStrategy;
};

export const analyzeTrack = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => InputSchema.parse(data))
  .handler(async ({ data }): Promise<FullAnalysis> => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("LOVABLE_API_KEY not configured");

    const systemPrompt = `You are UNMUTE, a music intelligence co-partner for independent producers.
You produce a complete, multi-phase analysis grounded in the user-provided lyrics, metadata and intention.
Never invent facts unsupported by the input. Be intelligent, clear, concise, no fluff.
All quoted hooks must come verbatim from the provided lyrics.`;

    const userPrompt = `Analyze the following track across six phases.

Track Name: ${data.trackName}
Intended Genre: ${data.genre || "(not provided)"}
Language: ${data.language || "(not provided)"}
Mood / Theme: ${data.mood || "(not provided)"}
Artist Intention: ${data.intention || "(not provided)"}

Lyrics / Hook Lines:
"""
${data.lyrics}
"""

Return six grounded phases:
- phase1 (Creative & Lyrical Breakdown): theme, genreReading{aligned,verdict}, lyricsInsight{tone,subject,message,hooks(1-3 verbatim)}, moodSignature(3 tags), producerNote.
- hook: pick the strongest hook line VERBATIM from the lyrics, with startSec/endSec (estimated 0-180), hookScore(0-100), replayPotential(0-100), reason.
- audience: primaryListener (one sentence), engagementPrediction(0-100), clusters(3 items with name, ageRange, affinity 0-100, short description).
- platforms: bestPlatform name, releaseStrategy (one sentence), fits (4 platforms from Spotify/YouTube/TikTok/Instagram Reels/SoundCloud/Apple Music with score 0-100, reason, projectedReach like "5k–20k").
- improvements: 4 items, each with area (one of the allowed areas), priority, and a specific suggestion tied to the lyrics or intention.
- consistency: uploadFrequency, retentionTip, releaseCadence, growthInsight — all tailored to this artist's stated intention.`;

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "full_analysis",
              description: "Return the full six-phase UNMUTE analysis.",
              parameters: {
                type: "object",
                properties: {
                  phase1: {
                    type: "object",
                    properties: {
                      theme: { type: "string" },
                      genreReading: {
                        type: "object",
                        properties: {
                          aligned: { type: "boolean" },
                          verdict: { type: "string" },
                        },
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
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "full_analysis" } },
      }),
    });

    if (!res.ok) {
      if (res.status === 429) throw new Error("Rate limit exceeded — please try again shortly.");
      if (res.status === 402) throw new Error("AI credits exhausted — add funds in Workspace > Usage.");
      const t = await res.text();
      console.error("AI gateway error", res.status, t);
      throw new Error("AI analysis failed");
    }

    const json = await res.json();
    const call = json.choices?.[0]?.message?.tool_calls?.[0];
    const args = call?.function?.arguments;
    if (!args) throw new Error("AI returned no structured output");
    const parsed = typeof args === "string" ? JSON.parse(args) : args;
    return parsed as FullAnalysis;
  });

// Backwards-compat export — returns just Phase 1 from the full analysis.
export const analyzePhase1 = analyzeTrack;
