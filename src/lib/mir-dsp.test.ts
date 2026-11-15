import { describe, it, expect } from "vitest";
import { computeMir, verifyFlags, type GlobalTrackDna, type PeakAndHookEvents } from "./mir-dsp";

const bands = (low: number, bass: number) => ({ sub_20_60: -30, bass_60_250: bass, low_mid_250_500: low, mid_500_2k: -30, presence_2k_5k: -30, brilliance_5k_10k: -40, air_10k_20k: -50 });
const dna = (o: Partial<GlobalTrackDna> = {}): GlobalTrackDna => ({ median_rms_db: -14, estimated_integrated_lufs: -12, median_crest_factor_db: 10, percussive_onset_rate: 1, spectral_bands_median_db: bands(-30, -30), vocal_midrange_ratio: 2, sub_stereo_correlation: 0.95, estimated_bpm: 90, tonal_brightness_centroid_hz: 1500, ...o });
const ev = (o: Partial<PeakAndHookEvents> = {}): PeakAndHookEvents => ({ hook_window: [30, 45], true_peak_dbtp: -1.5, hook_surge_delta_db: 2, lead_band_surge_db: 2, masking_alert_band: null, ...o });

describe("verified flags", () => {
  it("clipping only above -1.0 dBTP", () => {
    expect(verifyFlags(dna(), ev({ true_peak_dbtp: -1.0 })).clipping_risk).toBe(false);
    expect(verifyFlags(dna(), ev({ true_peak_dbtp: -0.9 })).clipping_risk).toBe(true);
  });
  it("low-mid mud only when 250–500 exceeds 60–250 by more than 2.5 dB", () => {
    expect(verifyFlags(dna({ spectral_bands_median_db: bands(-27.5, -30) }), ev()).low_mid_mud).toBe(false);
    expect(verifyFlags(dna({ spectral_bands_median_db: bands(-27, -30) }), ev()).low_mid_mud).toBe(true);
  });
  it("over-compressed only below 6.5 dB median crest", () => {
    expect(verifyFlags(dna({ median_crest_factor_db: 6.5 }), ev()).over_compressed).toBe(false);
    expect(verifyFlags(dna({ median_crest_factor_db: 6.4 }), ev()).over_compressed).toBe(true);
  });
  it("sub phase only below 0.7 correlation", () => {
    expect(verifyFlags(dna({ sub_stereo_correlation: 0.7 }), ev()).sub_phase_issue).toBe(false);
    expect(verifyFlags(dna({ sub_stereo_correlation: 0.69 }), ev()).sub_phase_issue).toBe(true);
  });
  it("lead masking only above +4 dB in 1.2–3.5 kHz at hook", () => {
    expect(verifyFlags(dna(), ev({ lead_band_surge_db: 4 })).lead_masking_at_hook).toBe(false);
    expect(verifyFlags(dna(), ev({ lead_band_surge_db: 4.1 })).lead_masking_at_hook).toBe(true);
  });
});

describe("median DNA ignores a loud solo", () => {
  it("quiet ballad with a short loud bright solo keeps a quiet median and puts the hook on the solo", () => {
    const fs = 8000, dur = 90, n = fs * dur, x = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / fs; x[i] = 0.05 * Math.sin(2 * Math.PI * 220 * t); if (t >= 60 && t < 72) x[i] += 0.5 * Math.sin(2 * Math.PI * 2500 * t); }
    const m = computeMir({ channels: [x], mono: x, fs, duration: dur, truePeakDbtp: -3, integratedLufs: -20, bpm: 70 })!;
    expect(m.global_track_dna.median_rms_db).toBeLessThan(-25);
    expect(m.peak_and_hook_events.hook_window[0]).toBeGreaterThanOrEqual(50);
    expect(m.peak_and_hook_events.hook_window[0]).toBeLessThanOrEqual(64);
    expect(m.verified_flags.lead_masking_at_hook).toBe(true);
  });
});
