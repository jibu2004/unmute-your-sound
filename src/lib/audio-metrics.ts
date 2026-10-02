// Browser-derived signal summary. No recording bytes are sent to the AI service.
export type AudioMetrics = {
  source: "browser-dsp";
  durationSeconds: number;
  samplePeakDbfs: number;
  /** 4x-oversampled peak (dBTP), BS.1770-4 style; null when not computed. */
  truePeakDbtp: number | null;
  /** BS.1770-4 method, browser measured; small (~±0.5 LU) deviation from DAW meters possible. */
  integratedLufs: number | null;
  /** Peak-to-RMS ratio in dB over the full file. */
  crestFactorDb: number | null;
  /** Loudness-range style spread (LU) of 3 s short-term loudness, 10th–95th percentile. */
  loudnessRangeLu: number | null;
  /** Timestamp of the largest sustained energy rise. Not a verified hook. */
  energyLiftSec: number | null;
  energy: number | null;
  bpm: number | null;
  musicalKey: string | null;
  loudnessImpression: string;
  vocalPresence: string;
  instrumentation: string[];
  productionNotes: string;
  sections: { label: string; startSec: number; endSec: number; note: string }[];
};

const optNum = (v: unknown, min: number, max: number) => {
  if (v === undefined || v === null) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new Error("Invalid audio measurements. Please process the track again.");
  return v;
};

export function validateAudioMetrics(value: unknown): AudioMetrics {
  if (!value || typeof value !== "object") throw new Error("Audio measurements are missing.");
  const m = value as Partial<AudioMetrics>;
  if (m.source !== "browser-dsp" || !Number.isFinite(m.durationSeconds) || (m.durationSeconds ?? 0) <= 0 || (m.durationSeconds ?? 0) > 18000 ||
    !Number.isFinite(m.samplePeakDbfs) || (m.samplePeakDbfs ?? 0) > 0 || (m.samplePeakDbfs ?? 0) < -150 ||
    m.energy !== null || m.bpm !== null || m.musicalKey !== null ||
    !Array.isArray(m.sections) || m.sections.length < 1 || m.sections.length > 8 ||
    m.sections.some(s => !s || typeof s.label !== "string" || !/^Segment [1-8]$/.test(s.label) || typeof s.note !== "string" || s.note.length > 250 || !Number.isFinite(s.startSec) || !Number.isFinite(s.endSec) || s.startSec < 0 || s.endSec <= s.startSec || s.endSec > (m.durationSeconds ?? 0) + 1)) {
    throw new Error("Invalid audio measurements. Please process the track again.");
  }
  const duration = m.durationSeconds as number;
  return {
    source: "browser-dsp", durationSeconds: duration,
    samplePeakDbfs: m.samplePeakDbfs as number,
    truePeakDbtp: optNum(m.truePeakDbtp, -150, 12),
    integratedLufs: optNum(m.integratedLufs, -100, 5),
    crestFactorDb: optNum(m.crestFactorDb, 0, 80),
    loudnessRangeLu: optNum(m.loudnessRangeLu, 0, 60),
    energyLiftSec: optNum(m.energyLiftSec, 0, duration + 1),
    energy: null, bpm: null, musicalKey: null, loudnessImpression: "Not assessed",
    vocalPresence: "Not measured", instrumentation: [],
    productionNotes: "Browser-measured levels (BS.1770-4 method) and estimated level-change boundaries; no listening or source separation performed.",
    sections: m.sections.map(s => ({ label: s.label, startSec: s.startSec, endSec: s.endSec, note: s.note })),
  };
}
