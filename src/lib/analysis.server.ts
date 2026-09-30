// Server-only signal interpretation. No audio bytes or unmeasured musical claims reach Gemini.
import { z } from "zod";
import type { FullAnalysis } from "./analysis-types";
import type { AudioMetrics } from "./audio-metrics";
export type { AudioMetrics } from "./audio-metrics";

export type AnalysisPayload = { analysis: FullAnalysis; audio: AudioMetrics | null };
const MODELS = ["gemini-2.0-flash", "gemini-1.5-flash"] as const;
const observation = z.string().trim().min(1).max(400);
const signalSchema = z.object({
  dynamics: observation,
  loudness: observation,
  timing: observation,
  structure: observation,
  action: observation,
});
const responseSchema = {
  type: "object",
  properties: Object.fromEntries(["dynamics", "loudness", "timing", "structure", "action"].map(key => [key, { type: "string" }])),
  required: ["dynamics", "loudness", "timing", "structure", "action"],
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

function timeLabel(sec: number) {
  const value = Math.max(0, Math.floor(sec));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

async function callGemini(apiKey: string, prompt: string): Promise<{ value: unknown; model: string }> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: `You interpret a browser-derived audio signal summary for music producers. The recording itself is NOT supplied. Only discuss the supplied sample peak, approximate loudness (if present), duration, and estimated level-change segments. Do not claim to know tempo, drift, lyrics, hook, genre, mood, vocals, instruments, dynamics beyond the provided measurements, musical structure, or audience/platform fit. No true peak or clipping diagnosis from sample peak alone. State "not assessed" or "insufficient signal data" for unavailable measures. Give a specific listening/checking action that is conditional, not an asserted fault. No invented numbers or claims of hearing. Return short strict JSON.` }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema },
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
    if (response?.status !== 404) break;
  }
  if (!response) throw new Error("Gemini analysis unavailable. Please retry.");
  if (!response.ok) {
    // Never log the request URL: it carries the API key.
    const code = response.status;
    if (code === 404) throw new Error("Gemini 2.0 Flash and 1.5 Flash are unavailable for this API key. Your recording is safe; choose an available model to finish the report.");
    if (code === 401 || code === 403) throw new Error("Gemini access failed. Check the saved API key and permissions.");
    if (code === 429 || code === 503) throw new Error("Gemini is busy right now. Your recording is safe; please retry shortly.");
    throw new Error(`Gemini analysis unavailable (${code}). Your recording is safe.`);
  }
  const json = await response.json();
  const text = json.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("");
  if (!text) throw new Error("Gemini returned no signal interpretation. Please retry.");
  try { return { value: JSON.parse(text), model }; }
  catch { throw new Error("Gemini returned an invalid signal interpretation. Please retry."); }
}

/** Signal-only report; no model output can supply unsupported scores or musical facts. */
export async function interpretTrack(apiKey: string, track: TrackContext, audio: AudioMetrics | null): Promise<{ report: FullAnalysis; model: string }> {
  if (!audio?.sections.length) throw new Error("Audio measurements are unavailable. Please process this track again.");
  const first = audio.sections[0];
  const loudness = audio.integratedLufs === null ? "unavailable" : `${audio.integratedLufs} LUFS (approximate browser estimate)`;
  const { value, model } = await callGemini(apiKey, `Track title (identifier only): ${track.title}\nBrowser-derived signal summary (no audio sent):\nDuration: ${audio.durationSeconds.toFixed(1)} seconds\nSample peak: ${audio.samplePeakDbfs} dBFS (not true peak)\nIntegrated loudness: ${loudness}\nLevel-change candidates, NOT song sections: ${audio.sections.map(s => `${s.label} ${timeLabel(s.startSec)}–${timeLabel(s.endSec)}`).join("; ")}\nBPM, timing drift, dynamic range, genre, mood, lyrics, vocal hooks, musical structure and listener behavior: not measured. Discuss only what these measurements support. Return dynamics, loudness, timing, structure and one conditional action.`);
  const parsed = signalSchema.safeParse(value);
  if (!parsed.success) throw new Error("Gemini returned an incomplete signal report. Please retry.");
  const signal = parsed.data;
  const window = `${timeLabel(first.startSec)}–${timeLabel(first.endSec)}`;
  const unknown = "Not assessed — insufficient signal data.";
  return { model, report: {
    source: "signal-only",
    telemetry: {
      release_score: null,
      critical_flag: { timestamp: timeLabel(first.startSec), headline: "Level segment for review", tactical_action: signal.action },
      platform_fit: { platform: "Not assessed", hook_window: window, rationale: unknown },
    },
    phase1: {
      theme: signal.structure,
      genreReading: { aligned: false, verdict: unknown },
      lyricsInsight: { tone: unknown, subject: unknown, message: unknown, hooks: [] },
      moodSignature: [],
      producerNote: `${signal.dynamics} ${signal.loudness}`,
    },
    hook: { hookLine: "Not assessed — audition this level segment", startSec: first.startSec, endSec: first.endSec, hookScore: 0, replayPotential: 0, reason: "This window is a browser-estimated level segment, not a detected vocal or musical hook." },
    audience: { primaryListener: unknown, engagementPrediction: 0, clusters: [] },
    platforms: { bestPlatform: unknown, releaseStrategy: unknown, fits: [] },
    improvements: [{ area: "Mix balance", suggestion: signal.action, priority: "medium" }],
    consistency: { uploadFrequency: unknown, retentionTip: unknown, releaseCadence: unknown, growthInsight: unknown },
    signal: { dynamics: signal.dynamics, loudness: signal.loudness, timing: signal.timing, structure: signal.structure },
  } };
}
