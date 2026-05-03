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

export const analyzePhase1 = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => InputSchema.parse(data))
  .handler(async ({ data }): Promise<Phase1Result> => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("LOVABLE_API_KEY not configured");

    const systemPrompt = `You are UNMUTE, a music intelligence co-partner for independent producers.
You produce a Creative & Lyrical Breakdown grounded ONLY in the user-provided lyrics, metadata and intention.
Never invent facts not supported by the input. Be intelligent, clear, concise. No fluff.`;

    const userPrompt = `Analyze the following track for Phase 1 (Creative & Lyrical Breakdown).

Track Name: ${data.trackName}
Intended Genre: ${data.genre || "(not provided)"}
Language: ${data.language || "(not provided)"}
Mood / Theme: ${data.mood || "(not provided)"}
Artist Intention: ${data.intention || "(not provided)"}

Lyrics / Hook Lines:
"""
${data.lyrics}
"""

Return:
1. theme — specific emotional theme tied to lyrics/intention (one sentence, not generic).
2. genreReading — does the intended genre align with the lyrical mood and metadata? aligned (boolean) + a one-sentence verdict.
3. lyricsInsight — tone (short phrase), subject (short phrase), message (one sentence), hooks (array of 1-3 repeated/strongest hook phrases verbatim from lyrics).
4. moodSignature — exactly 3 short mood tags (1-3 words each) drawn from lyrics + intention.
5. producerNote — one short, actionable suggestion to improve the track's emotional clarity.`;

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
              name: "phase1_breakdown",
              description: "Return Phase 1 Creative & Lyrical Breakdown.",
              parameters: {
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
                    additionalProperties: false,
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
                    additionalProperties: false,
                  },
                  moodSignature: {
                    type: "array",
                    items: { type: "string" },
                    minItems: 3,
                    maxItems: 3,
                  },
                  producerNote: { type: "string" },
                },
                required: ["theme", "genreReading", "lyricsInsight", "moodSignature", "producerNote"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "phase1_breakdown" } },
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
    return parsed as Phase1Result;
  });
