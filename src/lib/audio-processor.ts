import { labelArrangement, type AudioMetrics } from "./audio-metrics";
import { computeMir, type MirTelemetry } from "./mir-dsp";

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

export type UserContext = { vocalPresence?: "Vocal" | "Instrumental" | null };

export async function processAudio(file: Blob, ctx: UserContext = {}): Promise<AudioMetrics> {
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
    let bpm: number | null = null, tempoConfidence: number | null = null, musicalKey: string | null = null, keyConfidence: number | null = null, mode: "major" | "minor" | null = null;
    let spectrum: AudioMetrics["spectrum"] = null;
    let monoRef: Float32Array | null = null;
    let hook: { startSec: number; endSec: number; repetitionPct: number } | null = null;
    let mir: MirTelemetry | null = null;
    try {
      const mono = mixMono(channels);
      const tempo = detectTempo(mono, fs);
      if (tempo) { bpm = tempo.bpm; tempoConfidence = Math.round(tempo.confidence * 100); }
      const key = detectKey(mono, fs);
      if (key) { musicalKey = key.key; mode = key.mode; keyConfidence = Math.round(key.confidence * 100); }
      spectrum = spectralBands(mono, fs);
      hook = detectHookCandidate(mono, fs, levels, duration);
      monoRef = mono;
      try { mir = computeMir({ channels, mono, fs, duration, truePeakDbtp, integratedLufs, bpm }); } catch { mir = null; }
    } catch { /* leave musical metrics null */ }
    const labelled = labelArrangement(sections, duration, hook?.startSec, hook?.endSec).map(sec => {
      let bands: { sub: number; bass: number; mid: number; high: number } | null = null;
      try {
        if (monoRef) { const b = spectralBands(monoRef.subarray(Math.floor(sec.startSec * fs), Math.floor(sec.endSec * fs)), fs); if (b) bands = { sub: b.subPct, bass: b.bassPct, mid: b.midPct, high: b.highPct }; }
      } catch { bands = null; }
      return { ...sec, bands };
    });
    // Signal energy index: integrated loudness mapped -30..-6 LUFS -> 0..100 (measured, not AI).
    const energy = integratedLufs != null ? Math.max(0, Math.min(100, Math.round(((integratedLufs + 30) / 24) * 100))) : null;
    return {
      source: "browser-dsp", durationSeconds: duration,
      bpm, tempoConfidence, musicalKey, scale: mode, keyConfidence, spectrum, energy, mood: moodFrom(mode, bpm, energy),
      samplePeakDbfs: round1(db(peak)), truePeakDbtp, integratedLufs, crestFactorDb, loudnessRangeLu, energyLiftSec,
      hookStartSec: hook?.startSec ?? null, hookEndSec: hook?.endSec ?? null, hookRepetitionPct: hook?.repetitionPct ?? null, mir,
      loudnessImpression: "Not assessed", vocalPresence: ctx.vocalPresence ? `${ctx.vocalPresence} (artist-declared)` : "Not declared", instrumentation: [],
      productionNotes: "BS.1770-4 loudness, 4x true peak, spectral-flux tempo, Krumhansl-Schmuckler key and FFT band balance, all measured in the browser. Section names are estimated from level changes and the repeated hook window.", sections: labelled,
    };
  } finally { await context.close().catch(() => {}); }
}

// ---------- Musical DSP: FFT, tempo, key, spectral balance ----------
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

function magnitudes(x: Float32Array, start: number, size: number): Float64Array {
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (x[start + i] ?? 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)));
  fft(re, im);
  const mag = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

function mixMono(channels: Float32Array[]): Float32Array {
  const n = channels[0].length, out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i] / channels.length;
  return out;
}

/**
 * Comb-filter tempo estimate (60–180 BPM): spectral-flux onset envelope scored against
 * pulse trains at each candidate period, with octave (half/double-time) resolution.
 */
export function detectTempo(mono: Float32Array, fs: number): { bpm: number; confidence: number } | null {
  const size = 1024, hop = 512, frameRate = fs / hop;
  const frames = Math.floor((mono.length - size) / hop);
  if (frames < frameRate * 8) return null;
  const flux = new Float64Array(frames);
  let prev: Float64Array | null = null;
  for (let f = 0; f < frames; f++) {
    const mag = magnitudes(mono, f * hop, size);
    let s = 0;
    if (prev) for (let k = 1; k < mag.length; k++) { const d = Math.log1p(mag[k] * 10) - Math.log1p(prev[k] * 10); if (d > 0) s += d; }
    flux[f] = s; prev = mag;
  }
  const w = Math.round(frameRate / 2), onset = new Float64Array(frames);
  for (let i = 0; i < frames; i++) { let m = 0, c = 0; for (let j = Math.max(0, i - w); j < Math.min(frames, i + w); j++) { m += flux[j]; c++; } onset[i] = Math.max(0, flux[i] - m / c); }
  const total = onset.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  // Comb filter: for each period, best phase alignment of a pulse train (beats + half-beats).
  const comb = (bpm: number) => {
    const period = 60 * frameRate / bpm;
    let best = 0;
    const phases = Math.max(1, Math.floor(period));
    for (let p = 0; p < phases; p++) {
      let s = 0, n = 0;
      // On-beat energy minus off-beat (half-period) energy: rejects half-time and 1.5x aliases.
      for (let t = p; t < frames; t += period) { s += onset[Math.round(t)] ?? 0; s -= 0.5 * (onset[Math.round(t + period / 2)] ?? 0); n++; }
      if (n && s / n > best) best = s / n;
    }
    return best;
  };
  const scores: { bpm: number; s: number }[] = [];
  for (let bpm = 60; bpm <= 180; bpm += 0.5) scores.push({ bpm, s: comb(bpm) });
  const mean = scores.reduce((a, b) => a + b.s, 0) / scores.length;
  // Octave resolution: prefer the faster octave when it scores nearly as well (avoids half-time).
  const prior = (b: number) => Math.exp(-0.5 * Math.pow(Math.log2(b / 110) / 1.6, 2));
  scores.sort((a, b) => b.s * prior(b.bpm) - a.s * prior(a.bpm));
  let pick = scores[0];
  // If the midpoints between picked beats carry real onsets, the true pulse is twice as fast.
  const midRatio = (bpm: number) => {
    const period = 60 * frameRate / bpm; let best = { on: 0, mid: 0 };
    for (let p = 0; p < Math.floor(period); p++) {
      let on = 0, mid = 0, n = 0;
      for (let t = p; t < frames; t += period) { on += onset[Math.round(t)] ?? 0; mid += onset[Math.round(t + period / 2)] ?? 0; n++; }
      if (n && on / n > best.on) best = { on: on / n, mid: mid / n };
    }
    return best.on ? best.mid / best.on : 0;
  };
  if (pick.bpm * 2 <= 180 && midRatio(pick.bpm) >= 0.5) pick = { bpm: pick.bpm * 2, s: comb(pick.bpm * 2) };
  // Fine refinement ±1 BPM at 0.1 resolution.
  let fine = pick;
  for (let b = pick.bpm - 1; b <= pick.bpm + 1; b += 0.1) { const s = comb(b); if (s > fine.s) fine = { bpm: b, s }; }
  return { bpm: round1(fine.bpm), confidence: Math.max(0, Math.min(1, (fine.s - mean) / (fine.s || 1))) };
}

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const T_MAJOR = [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0];
const T_MINOR = [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0];
function corr(a: number[], b: number[]) {
  const ma = a.reduce((s, v) => s + v, 0) / 12, mb = b.reduce((s, v) => s + v, 0) / 12;
  let n = 0, da = 0, db2 = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db2 += (b[i] - mb) ** 2; }
  return da && db2 ? n / Math.sqrt(da * db2) : 0;
}

/** 12-semitone chromagram (65 Hz–2 kHz, log-compressed per frame) correlated with Krumhansl-Schmuckler + Temperley profiles. */
export function detectKey(mono: Float32Array, fs: number): { key: string; mode: "major" | "minor"; confidence: number } | null {
  const size = 16384, frames = Math.floor(mono.length / size);
  if (frames < 3) return null;
  const step = Math.max(1, Math.floor(frames / 80));
  const chroma = new Array(12).fill(0);
  for (let f = 0; f < frames; f += step) {
    const mag = magnitudes(mono, f * size, size);
    const c = new Array(12).fill(0);
    for (let k = 1; k < mag.length; k++) {
      const freq = k * fs / size;
      if (freq < 65 || freq > 2000) continue;
      const pc = ((Math.round(12 * Math.log2(freq / 440)) % 12) + 12 + 9) % 12; // A=9
      c[pc] += mag[k] * mag[k];
    }
    const mx = Math.max(...c);
    if (mx > 0) for (let i = 0; i < 12; i++) chroma[i] += Math.log1p(100 * c[i] / mx); // per-frame normalise so loud frames don't dominate
  }
  if (chroma.every(v => v === 0)) return null;
  const scores: { key: string; mode: "major" | "minor"; r: number }[] = [];
  for (let t = 0; t < 12; t++) {
    const rot = (p: number[]) => p.map((_, i) => p[(i - t + 12) % 12]);
    scores.push({ key: `${NOTES[t]} major`, mode: "major", r: (corr(chroma, rot(KS_MAJOR)) + corr(chroma, rot(T_MAJOR))) / 2 });
    scores.push({ key: `${NOTES[t]} minor`, mode: "minor", r: (corr(chroma, rot(KS_MINOR)) + corr(chroma, rot(T_MINOR))) / 2 });
  }
  scores.sort((a, b) => b.r - a.r);
  return { key: scores[0].key, mode: scores[0].mode, confidence: Math.max(0, Math.min(1, scores[0].r - scores[1].r + scores[0].r / 2)) };
}

/** Share of spectral power per band, sampled across the file. */
export function spectralBands(mono: Float32Array, fs: number) {
  const size = 8192, frames = Math.floor(mono.length / size);
  if (frames < 2) return null;
  const step = Math.max(1, Math.floor(frames / 60));
  const bands = { sub: 0, bass: 0, mid: 0, high: 0 };
  for (let f = 0; f < frames; f += step) {
    const mag = magnitudes(mono, f * size, size);
    for (let k = 1; k < mag.length; k++) {
      const freq = k * fs / size, p = mag[k] * mag[k];
      if (freq < 20) continue;
      if (freq < 80) bands.sub += p; else if (freq < 250) bands.bass += p; else if (freq < 4000) bands.mid += p; else if (freq <= 20000) bands.high += p;
    }
  }
  const total = bands.sub + bands.bass + bands.mid + bands.high;
  if (!total) return null;
  const pct = (v: number) => round1(100 * v / total);
  return { subPct: pct(bands.sub), bassPct: pct(bands.bass), midPct: pct(bands.mid), highPct: pct(bands.high) };
}

/** Transparent rule-based mood tag from measured mode, tempo and loudness. */
export function moodFrom(mode: "major" | "minor" | null, bpm: number | null, energy: number | null): string | null {
  if (!mode || bpm == null || energy == null) return null;
  const fast = bpm >= 115, hot = energy >= 60;
  if (mode === "major") return fast ? (hot ? "Euphoric · driving" : "Upbeat · bright") : (hot ? "Anthemic · warm" : "Calm · uplifting");
  return fast ? (hot ? "Dark · aggressive" : "Tense · restless") : (hot ? "Brooding · heavy" : "Melancholic · intimate");
}

/**
 * Hook candidate: 1-second chroma frames, diagonal self-similarity (a window that
 * harmonically repeats later in the song), weighted with sustained energy.
 * Heuristic — finds the most-repeated loud section (usually the chorus), not a verified hook.
 */
export function detectHookCandidate(mono: Float32Array, fs: number, quarterLevels: number[], duration: number) {
  const size = 8192, N = Math.floor(duration);
  const W = 8, HOOK = Math.min(15, Math.max(6, Math.floor(duration / 6)));
  if (N < W * 2 + 4) return null;
  const chroma: number[][] = [];
  for (let s = 0; s < N; s++) {
    const start = Math.max(0, Math.min(mono.length - size, Math.round((s + 0.5) * fs - size / 2)));
    const mag = magnitudes(mono, start, size);
    const c = new Array(12).fill(0);
    for (let k = 1; k < mag.length; k++) {
      const f = k * fs / size;
      if (f < 65 || f > 2000) continue;
      c[((Math.round(12 * Math.log2(f / 440)) % 12) + 21) % 12] += mag[k];
    }
    const norm = Math.hypot(...c) || 1;
    chroma.push(c.map(v => v / norm));
  }
  const sim = (a: number, b: number) => { let d = 0; for (let i = 0; i < 12; i++) d += chroma[a][i] * chroma[b][i]; return d; };
  const energy = Array.from({ length: N }, (_, s) => { let e = 0; for (let q = 0; q < 4; q++) e += quarterLevels[s * 4 + q] ?? 0; return e / 4; });
  const maxE = Math.max(...energy) || 1;
  const scores: { i: number; rep: number; score: number }[] = [];
  for (let i = 0; i + W <= N - W; i++) {
    let rep = 0;
    for (let j = i + W; j + W <= N; j++) {
      let s = 0;
      for (let k = 0; k < W; k++) s += sim(i + k, j + k);
      if (s / W > rep) rep = s / W;
    }
    let e = 0; const end = Math.min(N, i + HOOK);
    for (let k = i; k < end; k++) e += energy[k] / maxE;
    e /= end - i;
    scores.push({ i, rep, score: 0.65 * rep + 0.35 * Math.sqrt(e) });
  }
  if (!scores.length) return null;
  const best = Math.max(...scores.map(s => s.score));
  const pick = scores.find(s => s.score >= best * 0.97)!;
  // Snap to the phrase boundary: strongest transitional onset (harmonic change + energy rise)
  // up to 35 s before / 2 s after the raw pick, so the window starts on the downbeat, not mid-phrase.
  const novelty = (s: number) => s <= 0 ? 0 : (1 - sim(s - 1, s)) + Math.max(0, (energy[s] - energy[s - 1]) / maxE) * 2;
  let snap = pick.i, bestN = novelty(pick.i) * 1.1;
  for (let s = Math.max(1, pick.i - 35); s <= Math.min(N - 1, pick.i + 2); s++) { const n = novelty(s); if (n > bestN) { bestN = n; snap = s; } }
  return { startSec: snap, endSec: Math.min(duration, snap + HOOK), repetitionPct: Math.round(Math.max(0, Math.min(1, pick.rep)) * 100) };
}
