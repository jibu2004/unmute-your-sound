import { BAND_KEYS, verifyFlags, type MirTelemetry, type BandKey } from "./mir-dsp";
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
  sections: ArrangementSection[];
  /** Median track DNA + hook events + math-only verified flags (sliding-window DSP). */
  mir?: MirTelemetry | null;
};

export type BandShare = { sub: number; bass: number; mid: number; high: number };
export type ArrangementSection = { label: string; startSec: number; endSec: number; note: string; bands?: BandShare | null };

const LABEL_RE = /^(Segment [1-8]|Intro|Verse [1-4]|Pre-Chorus|Chorus \/ Hook|Chorus [1-4]|Bridge|Breakdown|Outro)$/;

/** Rule-based arrangement tags anchored to the measured hook window (estimates, not confirmed song parts). */
export function labelArrangement<T extends { startSec: number; endSec: number; label: string; note: string }>(raw: T[], duration: number, hookStart: number | null | undefined, hookEnd: number | null | undefined): T[] {
  let secs = [...raw].sort((a, b) => a.startSec - b.startSec);
  if (hookStart != null && hookEnd != null && hookEnd > hookStart) {
    const cuts = new Set<number>(secs.map(s => s.startSec));
    for (const c of [hookStart, hookEnd]) if (c > 4 && c < duration - 4 && ![...cuts].some(x => Math.abs(x - c) < 4)) cuts.add(c);
    const starts = [...cuts].sort((a, b) => a - b).slice(0, 8);
    secs = starts.map((st, i) => ({ ...(secs.find(s => s.startSec <= st && s.endSec > st) ?? secs[0]), startSec: st, endSec: starts[i + 1] ?? duration }));
  }
  const hookLen = hookStart != null && hookEnd != null ? hookEnd - hookStart : 0;
  const isHook = (s: T) => hookStart != null && hookEnd != null && (Math.min(s.endSec, hookEnd) - Math.max(s.startSec, hookStart)) >= Math.max(3, 0.5 * Math.min(hookLen, s.endSec - s.startSec));
  let verse = 0, chorus = 0, sawChorus = false;
  return secs.map((s, i) => {
    const last = i === secs.length - 1 && secs.length > 2;
    let label: string, note: string;
    if (isHook(s)) { chorus++; sawChorus = true; label = chorus === 1 ? "Chorus / Hook" : `Chorus ${chorus}`; note = "Anchored to the most-repeated harmonic window (measured); musical role estimated."; }
    else if (i === 0 && secs.length > 1) { label = "Intro"; note = "Opening section before the first level change (estimated role)."; }
    else if (last) { label = "Outro"; note = "Closing section after the final level change (estimated role)."; }
    else if (sawChorus && chorus >= 2 && verse >= 2) { label = "Bridge"; note = "Contrasting section after repeated choruses (estimated role)."; }
    else { verse = Math.min(4, verse + 1); label = `Verse ${verse}`; note = "Section between level changes, outside the hook window (estimated role)."; }
    return { ...s, label, note };
  });
}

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
    m.sections.some(s => !s || typeof s.label !== "string" || !LABEL_RE.test(s.label) || typeof s.note !== "string" || s.note.length > 250 || !Number.isFinite(s.startSec) || !Number.isFinite(s.endSec) || s.startSec < 0 || s.endSec <= s.startSec || s.endSec > (m.durationSeconds ?? 0) + 1)) {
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
    productionNotes: "Browser-measured loudness, true peak, tempo, key and spectral balance; section names are estimated from level changes and the repeated hook window.",
    sections: m.sections.map(s => ({ label: s.label, startSec: s.startSec, endSec: s.endSec, note: s.note, bands: bandsOf(s.bands) })),
    mir: mirOf(m.mir, duration),
  };
}

function bandsOf(b: unknown): BandShare | null {
  if (!b || typeof b !== "object") return null;
  const o = b as Record<string, unknown>;
  const v = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) && (o[k] as number) >= 0 && (o[k] as number) <= 100 ? (o[k] as number) : null);
  const r = { sub: v("sub"), bass: v("bass"), mid: v("mid"), high: v("high") };
  return Object.values(r).every(x => x !== null) ? (r as BandShare) : null;
}

/** Validate client MIR numbers and recompute verified flags server-side (never trust client flags). */
function mirOf(v: unknown, duration: number): MirTelemetry | null {
  try {
    if (!v || typeof v !== "object") return null;
    const o = v as MirTelemetry, d = o.global_track_dna, e = o.peak_and_hook_events;
    const n = (x: unknown, lo: number, hi: number) => { if (typeof x !== "number" || !Number.isFinite(x) || x < lo || x > hi) throw new Error("bad"); return x; };
    const nn = (x: unknown, lo: number, hi: number) => (x == null ? null : n(x, lo, hi));
    const bands = Object.fromEntries(BAND_KEYS.map(k => [k, n(d.spectral_bands_median_db?.[k], -200, 60)])) as Record<BandKey, number>;
    const dna = {
      median_rms_db: n(d.median_rms_db, -200, 12), estimated_integrated_lufs: nn(d.estimated_integrated_lufs, -100, 5),
      median_crest_factor_db: n(d.median_crest_factor_db, 0, 80), percussive_onset_rate: n(d.percussive_onset_rate, 0, 50),
      spectral_bands_median_db: bands, vocal_midrange_ratio: n(d.vocal_midrange_ratio, 0, 1e9),
      sub_stereo_correlation: nn(d.sub_stereo_correlation, -1, 1), estimated_bpm: nn(d.estimated_bpm, 40, 250),
      tonal_brightness_centroid_hz: n(d.tonal_brightness_centroid_hz, 0, 30000),
    };
    if (!Array.isArray(e.hook_window)) return null;
    const hs = n(e.hook_window[0], 0, duration + 1), he = n(e.hook_window[1], 0, duration + 1);
    if (he <= hs) return null;
    const ev = {
      hook_window: [hs, he] as [number, number], true_peak_dbtp: nn(e.true_peak_dbtp, -150, 12),
      hook_surge_delta_db: n(e.hook_surge_delta_db, -100, 100), lead_band_surge_db: n(e.lead_band_surge_db, -100, 100),
      masking_alert_band: e.masking_alert_band && (BAND_KEYS as readonly string[]).includes(e.masking_alert_band) ? e.masking_alert_band : null,
    };
    return { global_track_dna: dna, peak_and_hook_events: ev, verified_flags: verifyFlags(dna, ev), windows: n(o.windows, 1, 100000) };
  } catch { return null; }
}
