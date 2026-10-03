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
  /** Hook candidate from chroma self-similarity (repeated harmony) + sustained energy. Heuristic. */
  hookStartSec?: number | null;
  hookEndSec?: number | null;
  /** Mean chroma cosine similarity of the candidate with its best later repeat (0–100). */
  hookRepetitionPct?: number | null;
  /** Signal energy index 0–100 mapped from integrated loudness (measured). */
  energy: number | null;
  /** Spectral-flux onset autocorrelation tempo. */
  bpm: number | null;
  /** Comb-filter peak prominence 0–100. */
  tempoConfidence?: number | null;
  /** Mode from key detection. */
  scale?: "major" | "minor" | null;
  /** Krumhansl-Schmuckler key estimate, e.g. "F minor". */
  musicalKey: string | null;
  keyConfidence?: number | null;
  /** Share of spectral power per band (percent). */
  spectrum?: { subPct: number; bassPct: number; midPct: number; highPct: number } | null;
  /** Rule-based tag from measured mode + tempo + energy. */
  mood?: string | null;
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
    !Number.isFinite(m.samplePeakDbfs) || (m.samplePeakDbfs ?? 0) > 12 || (m.samplePeakDbfs ?? 0) < -150 ||
    (m.musicalKey != null && (typeof m.musicalKey !== "string" || !/^[A-G]#? (major|minor)$/.test(m.musicalKey))) ||
    (m.mood != null && (typeof m.mood !== "string" || m.mood.length > 60)) ||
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
    hookStartSec: optNum(m.hookStartSec, 0, duration + 1),
    hookEndSec: optNum(m.hookEndSec, 0, duration + 1),
    hookRepetitionPct: optNum(m.hookRepetitionPct, 0, 100),
    energy: optNum(m.energy, 0, 100), bpm: optNum(m.bpm, 40, 250), tempoConfidence: optNum(m.tempoConfidence, 0, 100),
    scale: m.scale === "major" || m.scale === "minor" ? m.scale : null,
    musicalKey: m.musicalKey ?? null, keyConfidence: optNum(m.keyConfidence, 0, 100),
    spectrum: m.spectrum && typeof m.spectrum === "object" ? {
      subPct: optNum(m.spectrum.subPct, 0, 100) ?? 0, bassPct: optNum(m.spectrum.bassPct, 0, 100) ?? 0,
      midPct: optNum(m.spectrum.midPct, 0, 100) ?? 0, highPct: optNum(m.spectrum.highPct, 0, 100) ?? 0,
    } : null,
    mood: m.mood ?? null, loudnessImpression: "Not assessed",
    vocalPresence: typeof m.vocalPresence === "string" && /^(Vocal|Instrumental) \(artist-declared\)$/.test(m.vocalPresence) ? m.vocalPresence : "Not declared",
    instrumentation: [],
    productionNotes: "Browser-measured loudness, true peak, tempo, key and spectral balance; segment boundaries are level changes, not confirmed sections.",
    sections: m.sections.map(s => ({ label: s.label, startSec: s.startSec, endSec: s.endSec, note: s.note })),
  };
}
