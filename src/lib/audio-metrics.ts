// Browser-derived signal summary. No recording bytes are sent to the AI service.
export type AudioMetrics = {
  source: "browser-dsp";
  durationSeconds: number;
  samplePeakDbfs: number;
  integratedLufs: number | null;
  energy: number | null;
  bpm: number | null;
  musicalKey: string | null;
  loudnessImpression: string;
  vocalPresence: string;
  instrumentation: string[];
  productionNotes: string;
  sections: { label: string; startSec: number; endSec: number; note: string }[];
};

export function validateAudioMetrics(value: unknown): AudioMetrics {
  if (!value || typeof value !== "object") throw new Error("Audio measurements are missing.");
  const m = value as Partial<AudioMetrics>;
  if (m.source !== "browser-dsp" || !Number.isFinite(m.durationSeconds) || (m.durationSeconds ?? 0) <= 0 || (m.durationSeconds ?? 0) > 18000 ||
    !Number.isFinite(m.samplePeakDbfs) || (m.samplePeakDbfs ?? 0) > 0 || (m.samplePeakDbfs ?? 0) < -150 ||
    (m.integratedLufs !== null && (!Number.isFinite(m.integratedLufs) || (m.integratedLufs ?? 0) > 5 || (m.integratedLufs ?? 0) < -100)) ||
    m.energy !== null || m.bpm !== null || m.musicalKey !== null ||
    !Array.isArray(m.sections) || m.sections.length < 1 || m.sections.length > 8 ||
    m.sections.some(s => !s || typeof s.label !== "string" || !/^Segment [1-8]$/.test(s.label) || typeof s.note !== "string" || s.note.length > 250 || !Number.isFinite(s.startSec) || !Number.isFinite(s.endSec) || s.startSec < 0 || s.endSec <= s.startSec || s.endSec > (m.durationSeconds ?? 0) + 1)) {
    throw new Error("Invalid audio measurements. Please process the track again.");
  }
  return {
    source: "browser-dsp", durationSeconds: m.durationSeconds as number,
    samplePeakDbfs: m.samplePeakDbfs as number, integratedLufs: m.integratedLufs as number | null,
    energy: null, bpm: null, musicalKey: null, loudnessImpression: "Not assessed",
    vocalPresence: "Not measured", instrumentation: [],
    productionNotes: "Browser-measured levels and estimated level-change boundaries; no listening or source separation performed.",
    sections: m.sections.map(s => ({ label: s.label, startSec: s.startSec, endSec: s.endSec, note: s.note })),
  };
}