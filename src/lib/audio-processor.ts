import type { AudioMetrics } from "./audio-metrics";

const round1 = (v: number) => Math.round(v * 10) / 10;
const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));

// K-weighting biquads (BS.1770-4) designed for an arbitrary sample rate.
function kWeightCoeffs(fs: number) {
  // Stage 1: high shelf
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan(Math.PI * f0 / fs);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const s1 = { b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
  // Stage 2: high pass
  f0 = 38.13547087602444; Q = 0.5003270373238773;
  K = Math.tan(Math.PI * f0 / fs);
  a0 = 1 + K / Q + K * K;
  const s2 = { b: [1, -2, 1], a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
  return [s1, s2];
}

function kWeighted(x: Float32Array, fs: number): Float32Array {
  const out = new Float32Array(x.length);
  const stages = kWeightCoeffs(fs);
  let src: Float32Array = x;
  for (const { b, a } of stages) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < src.length; i++) {
      const xi = src[i];
      const y = b[0] * xi + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = y;
      out[i] = y;
    }
    src = out;
  }
  return out;
}

// 4x oversampling via 48-tap windowed-sinc polyphase interpolation for true peak.
function truePeak(channels: Float32Array[]): number {
  const taps = 12, phases = 4;
  const coeffs: number[][] = [];
  for (let p = 1; p < phases; p++) {
    const row: number[] = [];
    for (let k = -taps + 1; k <= taps; k++) {
      const t = k - p / phases;
      const sinc = Math.sin(Math.PI * t) / (Math.PI * t);
      const w = 0.5 + 0.5 * Math.cos(Math.PI * t / taps);
      row.push(sinc * w);
    }
    coeffs.push(row);
  }
  let peak = 0;
  for (const ch of channels) {
    const n = ch.length;
    for (let i = 0; i < n; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
      // Only interpolate near loud samples to keep long files fast.
      if (v < peak * 0.5 || i < taps || i + taps >= n) continue;
      for (const row of coeffs) {
        let s = 0;
        for (let k = 0; k < row.length; k++) s += row[k] * ch[i - taps + 1 + k];
        const a = Math.abs(s);
        if (a > peak) peak = a;
      }
    }
  }
  return peak;
}

export async function processAudio(file: Blob): Promise<AudioMetrics> {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await file.arrayBuffer());
    const { length, sampleRate: fs, numberOfChannels, duration } = decoded;
    if (!length || !Number.isFinite(duration)) throw new Error("Audio could not be decoded.");
    const channels = Array.from({ length: numberOfChannels }, (_, i) => decoded.getChannelData(i));

    // Sample peak + full-file RMS.
    let peak = 0, sumSq = 0;
    for (const ch of channels) for (let i = 0; i < length; i++) { const v = ch[i]; const a = Math.abs(v); if (a > peak) peak = a; sumSq += v * v; }
    const rms = Math.sqrt(sumSq / (length * numberOfChannels));
    const crestFactorDb = rms > 1e-7 ? round1(db(peak) - db(rms)) : null;

    let truePeakDbtp: number | null = null;
    try { truePeakDbtp = round1(db(truePeak(channels))); } catch { /* leave null */ }

    // BS.1770-4: K-weight, 400 ms blocks / 75% overlap, -70 abs & -10 rel gates.
    let integratedLufs: number | null = null;
    let loudnessRangeLu: number | null = null;
    try {
      const weighted = channels.map(ch => kWeighted(ch, fs));
      const L = (p: number) => -0.691 + 10 * Math.log10(p);
      const powers = (blockSec: number, hopSec: number) => {
        const block = Math.round(blockSec * fs), hop = Math.round(hopSec * fs), out: number[] = [];
        for (let o = 0; o + block <= length; o += hop) {
          let sum = 0;
          for (const w of weighted) { let e = 0; for (let i = o; i < o + block; i++) e += w[i] * w[i]; sum += e / block; }
          out.push(sum);
        }
        return out;
      };
      const momentary = powers(0.4, 0.1).filter(p => p > 0 && L(p) > -70);
      if (momentary.length) {
        const rel = L(momentary.reduce((a, b) => a + b, 0) / momentary.length) - 10;
        const gated = momentary.filter(p => L(p) > rel);
        if (gated.length) integratedLufs = round1(L(gated.reduce((a, b) => a + b, 0) / gated.length));
      }
      // Loudness range (EBU Tech 3342 style): 3 s blocks, -20 LU relative gate.
      const short = powers(3, 1).filter(p => p > 0 && L(p) > -70);
      if (short.length >= 3) {
        const rel = L(short.reduce((a, b) => a + b, 0) / short.length) - 20;
        const vals = short.filter(p => L(p) > rel).map(L).sort((a, b) => a - b);
        if (vals.length >= 3) {
          const pct = (q: number) => vals[Math.min(vals.length - 1, Math.round(q * (vals.length - 1)))];
          loudnessRangeLu = round1(pct(0.95) - pct(0.1));
        }
      }
    } catch { /* memory-constrained browsers keep peak data */ }

    // Quarter-second energy envelope for segments and energy lift.
    const win = Math.max(1, Math.floor(fs / 4));
    const levels: number[] = [];
    for (let s = 0; s < length; s += win) {
      let sum = 0, count = 0;
      for (let i = s; i < Math.min(length, s + win); i += 8) { let f = 0; for (const ch of channels) f += ch[i] * ch[i]; sum += f / numberOfChannels; count++; }
      levels.push(count ? sum / count : 0);
    }
    const boundaries = [0];
    let bestLift = 0, energyLiftSec: number | null = null;
    for (let i = 8; i < levels.length - 8; i++) {
      const before = levels.slice(i - 8, i).reduce((a, b) => a + b, 0) / 8;
      const after = levels.slice(i, i + 8).reduce((a, b) => a + b, 0) / 8;
      if (before <= 1e-7 || after <= 1e-7) continue;
      const change = 10 * Math.log10(after / before);
      if (change > bestLift && change >= 3) { bestLift = change; energyLiftSec = round1(i / 4); }
      if (i % 4 === 0 && boundaries.length < 6 && Math.abs(change) >= 5 && i / 4 - boundaries[boundaries.length - 1] >= 10 && duration - i / 4 >= 10) boundaries.push(i / 4);
    }
    const sections = boundaries.map((startSec, i) => ({
      label: `Segment ${i + 1}`, startSec, endSec: boundaries[i + 1] ?? duration,
      note: i === 0 ? "Opening level segment (measured audio)." : "Estimated boundary at a sustained level change; musical role unverified.",
    }));
    return {
      source: "browser-dsp", durationSeconds: duration,
      samplePeakDbfs: round1(db(peak)), truePeakDbtp, integratedLufs, crestFactorDb, loudnessRangeLu, energyLiftSec,
      energy: null, bpm: null, musicalKey: null,
      loudnessImpression: "Not assessed", vocalPresence: "Not measured", instrumentation: [],
      productionNotes: "BS.1770-4 method, browser measured. No semantic listening performed.", sections,
    };
  } finally { await context.close().catch(() => {}); }
}
