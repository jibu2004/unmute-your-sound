import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { validateAudioMetrics } from "./audio-metrics";

/**
 * Public demo analysis: interprets browser-measured telemetry without saving
 * anything. No raw audio is received and nothing is persisted.
 */
export const runDemoAnalysis = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({
      title: z.string().trim().min(1).max(120),
      genre: z.string().trim().max(60).optional(),
      metrics: z.unknown(),
    }).parse(data),
  )
  .handler(async ({ data }) => {
    const apiKey = process.env["AI_API_KEY"];
    if (!apiKey) return { ok: false as const, error: "AI is not configured right now." };
    try {
      const audio = validateAudioMetrics(data.metrics);
      const { interpretTrack } = await import("./analysis.server");
      const { report } = await interpretTrack(apiKey, { title: data.title, genre: data.genre || null, durationSeconds: audio.durationSeconds }, audio);
      return { ok: true as const, report, audio };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : "Analysis failed. Please retry." };
    }
  });
