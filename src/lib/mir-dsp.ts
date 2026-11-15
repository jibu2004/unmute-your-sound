// Neuro-symbolic MIR layer: 4 s sliding windows (50% overlap) split into a median "track DNA"
// (top 15% energy windows excluded) and peak/hook events, plus math-only verified flags.
// Runs entirely in the browser; only these numbers are sent to the AI.

export const BAND_KEYS = ["sub_20_60", "bass_60_250", "low_mid_250_500", "mid_500_2k", "presence_2k_5k", "brilliance_5k_10k", "air_10k_20k"] as const;
export type BandKey = typeof BAND_KEYS[number];
const BAND_RANGES: Record<BandKey, [number, number]> = {
  sub_20_60: [20, 60], bass_60_250: [60, 250], low_mid_250_500: [250, 500], mid_500_2k: [500, 2000],
  presence_2k_5k: [2000, 5000], brilliance_5k_10k: [5000, 10000], air_10k_20k: [10000, 20000],
};

export type GlobalTrackDna = {
  median_rms_db: number; estimated_integrated_lufs: number | null; median_crest_factor_db: number;
  percussive_onset_rate: number; spectral_bands_median_db: Record<BandKey, number>;
  vocal_midrange_ratio: number; sub_stereo_correlation: number | null;
  estimated_bpm: number | null; tonal_brightness_centroid_hz: number;
};
export type PeakAndHookEvents = {
  hook_window: [number, number]; true_peak_dbtp: number | null;
  hook_surge_delta_db: number; lead_band_surge_db: number; masking_alert_band: BandKey | null;
};
export type VerifiedFlags = {
  clipping_risk: boolean; low_mid_mud: boolean; over_compressed: boolean; sub_phase_issue: boolean; lead_masking_at_hook: boolean;
};
export type MirTelemetry = { global_track_dna: GlobalTrackDna; peak_and_hook_events: PeakAndHookEvents; verified_flags: VerifiedFlags; windows: number };

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const dB = (p: number) => 10 * Math.log10(Math.max(p, 1e-12));
const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

function fftMag2(x: Float32Array, start: number, n: number, win: Float64Array): Float64Array {
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[start + i] ?? 0) * win[i];
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2; const tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
  }
  const out = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) out[i] = re[i] * re[i] + im[i] * im[i]; return out;
}

/** Two cascaded one-pole low-pass filters (~12 dB/oct) at fc. */
function lowpass(x: Float32Array, fs: number, fc: number): Float32Array {
  const a = Math.exp(-2 * Math.PI * fc / fs), out = new Float32Array(x.length); let y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { y1 = (1 - a) * x[i] + a * y1; y2 = (1 - a) * y1 + a * y2; out[i] = y2; }
  return out;
}

export type MirInput = { channels: Float32Array[]; mono: Float32Array; fs: number; duration: number; truePeakDbtp: number | null; integratedLufs: number | null; bpm: number | null };

export function computeMir({ channels, mono, fs, duration, truePeakDbtp, integratedLufs, bpm }: MirInput): MirTelemetry | null {
  const W = Math.round(4 * fs), H = Math.round(2 * fs);
  if (mono.length < W) return null;
  // Frame spectrogram (2048 / hop 1024) shared by all window metrics.
  const N = 2048, hop = 1024, hann = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
  const binHz = fs / N, nFrames = Math.floor((mono.length - N) / hop) + 1;
  const bin = (f: number) => Math.min(N / 2 - 1, Math.max(1, Math.round(f / binHz)));
  const sumBins = (m: Float64Array, lo: number, hi: number) => { let s = 0; for (let k = bin(lo); k < bin(hi); k++) s += m[k]; return s; };
  const frames: { bands: number[]; vocal: number; sub: number; lead: number; centroid: number; low: number }[] = [];
  for (let f = 0; f < nFrames; f++) {
    const m = fftMag2(mono, f * hop, N, hann);
    let num = 0, den = 0; for (let k = 1; k < N / 2; k++) { num += k * binHz * m[k]; den += m[k]; }
    frames.push({
      bands: BAND_KEYS.map(b => sumBins(m, BAND_RANGES[b][0], Math.min(BAND_RANGES[b][1], fs / 2 - binHz))),
      vocal: sumBins(m, 300, 3500), sub: sumBins(m, 20, 120), lead: sumBins(m, 1200, 3500), centroid: den > 0 ? num / den : 0,
      low: sumBins(m, 40, 120),
    });
  }
  // Low-end (40–120 Hz) onsets: half-wave rectified log-flux over an adaptive median threshold.
  const lowLog = frames.map(fr => Math.log1p(fr.low * 1e3));
  const flux = lowLog.map((v, i) => Math.max(0, v - (lowLog[i - 1] ?? v)));
  const fluxMed = median(flux.filter(v => v > 0));
  const onsetFrames: number[] = []; const minGap = Math.ceil(0.1 * fs / hop);
  for (let i = 1; i < flux.length - 1; i++) {
    const lo = Math.max(0, i - 8), local = flux.slice(lo, i + 9); const thr = Math.max(fluxMed * 1.5, median(local) * 1.5 + 0.02);
    if (flux[i] > thr && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1] && (!onsetFrames.length || i - onsetFrames[onsetFrames.length - 1] >= minGap)) onsetFrames.push(i);
  }
  // Sub (<150 Hz) L/R correlation for stereo files.
  const subL = channels.length > 1 ? lowpass(channels[0], fs, 150) : null, subR = channels.length > 1 ? lowpass(channels[1], fs, 150) : null;

  type Win = { start: number; rmsDb: number; crest: number; onsetRate: number; bandsDb: number[]; vocalRatio: number; corr: number | null; centroid: number; leadDb: number; energy: number };
  const wins: Win[] = [];
  for (let s = 0; s + W <= mono.length; s += H) {
    let sq = 0, pk = 0; for (let i = s; i < s + W; i++) { const v = mono[i]; sq += v * v; const a = v < 0 ? -v : v; if (a > pk) pk = a; }
    const ms = sq / W, rmsDb = dB(ms);
    const f0 = Math.floor(s / hop), f1 = Math.min(frames.length, Math.floor((s + W - N) / hop) + 1), fr = frames.slice(f0, f1);
    if (!fr.length) continue;
    const mean = (g: (x: typeof fr[number]) => number) => fr.reduce((a, x) => a + g(x), 0) / fr.length;
    let corr: number | null = null;
    if (subL && subR) { let lr = 0, ll = 0, rr = 0; for (let i = s; i < s + W; i += 2) { lr += subL[i] * subR[i]; ll += subL[i] * subL[i]; rr += subR[i] * subR[i]; } corr = ll > 1e-9 && rr > 1e-9 ? lr / Math.sqrt(ll * rr) : null; }
    wins.push({
      start: s / fs, rmsDb, crest: pk > 0 && ms > 0 ? 20 * Math.log10(pk) - rmsDb : 0,
      onsetRate: onsetFrames.filter(o => o >= f0 && o < f1).length / 4,
      bandsDb: BAND_KEYS.map((_, b) => dB(mean(x => x.bands[b]) / N)),
      vocalRatio: mean(x => x.vocal) / Math.max(mean(x => x.sub), 1e-9), corr, centroid: mean(x => x.centroid),
      leadDb: dB(mean(x => x.lead) / N), energy: ms,
    });
  }
  if (!wins.length) return null;
  // Global DNA: median over windows excluding the loudest 15%.
  const cut = [...wins].sort((a, b) => b.energy - a.energy)[Math.floor(wins.length * 0.15)]?.energy ?? Infinity;
  const bed = wins.length >= 4 ? wins.filter(w => w.energy <= cut) : wins;
  const med = (g: (w: Win) => number) => median(bed.map(g));
  const bandsMed = BAND_KEYS.map((_, b) => med(w => w.bandsDb[b]));
  const corrs = bed.map(w => w.corr).filter((c): c is number => c != null);
  const dna: GlobalTrackDna = {
    median_rms_db: r1(med(w => w.rmsDb)), estimated_integrated_lufs: integratedLufs,
    median_crest_factor_db: r1(med(w => w.crest)), percussive_onset_rate: r2(med(w => w.onsetRate)),
    spectral_bands_median_db: Object.fromEntries(BAND_KEYS.map((k, i) => [k, r1(bandsMed[i])])) as Record<BandKey, number>,
    vocal_midrange_ratio: r2(med(w => w.vocalRatio)), sub_stereo_correlation: corrs.length ? r2(median(corrs)) : null,
    estimated_bpm: bpm, tonal_brightness_centroid_hz: Math.round(med(w => w.centroid)),
  };
  // Hook: 15 s span with the highest loudness + 1.2–3.5 kHz presence + spectral density surge vs the bed.
  const medRms = med(w => w.rmsDb), medLead = med(w => w.leadDb);
  const score = wins.map(w => (w.rmsDb - medRms) + (w.leadDb - medLead) + w.bandsDb.reduce((a, v, i) => a + Math.max(0, v - bandsMed[i]), 0) / BAND_KEYS.length);
  const span = Math.min(wins.length, 7);
  let best = 0, bestScore = -Infinity;
  for (let i = 0; i + span <= wins.length; i++) { const sc = score.slice(i, i + span).reduce((a, b) => a + b, 0); if (sc > bestScore) { bestScore = sc; best = i; } }
  const hw = wins.slice(best, best + span), hmean = (g: (w: Win) => number) => hw.reduce((a, w) => a + g(w), 0) / hw.length;
  const hookStart = r1(wins[best].start), hookEnd = r1(Math.min(duration, hookStart + 15));
  const bandDeltas = BAND_KEYS.map((_, b) => hmean(w => w.bandsDb[b]) - bandsMed[b]);
  const maxIdx = bandDeltas.reduce((bi, v, i) => (v > bandDeltas[bi] ? i : bi), 0);
  const events: PeakAndHookEvents = {
    hook_window: [hookStart, hookEnd], true_peak_dbtp: truePeakDbtp,
    hook_surge_delta_db: r1(hmean(w => w.rmsDb) - medRms), lead_band_surge_db: r1(hmean(w => w.leadDb) - medLead),
    masking_alert_band: bandDeltas[maxIdx] >= 3.5 ? BAND_KEYS[maxIdx] : null,
  };
  return { global_track_dna: dna, peak_and_hook_events: events, verified_flags: verifyFlags(dna, events), windows: wins.length };
}

/** Deterministic guardrails — pure math, decided before the AI is called. */
export function verifyFlags(dna: GlobalTrackDna, ev: PeakAndHookEvents): VerifiedFlags {
  const b = dna.spectral_bands_median_db;
  return {
    clipping_risk: ev.true_peak_dbtp != null && ev.true_peak_dbtp > -1.0,
    low_mid_mud: b.low_mid_250_500 - b.bass_60_250 > 2.5,
    over_compressed: dna.median_crest_factor_db < 6.5,
    sub_phase_issue: dna.sub_stereo_correlation != null && dna.sub_stereo_correlation < 0.7,
    lead_masking_at_hook: ev.lead_band_surge_db > 4.0,
  };
}
