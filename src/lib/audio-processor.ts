import type { AudioMetrics } from "./audio-metrics";

// Uses decoded PCM locally; reports sample peak, gated K-weighted loudness estimate,
// and energy-change candidates. These boundaries are not semantic song sections.
export async function processAudio(file: Blob): Promise<AudioMetrics> {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await file.arrayBuffer());
    const { length, sampleRate, numberOfChannels, duration } = decoded;
    if (!length || !Number.isFinite(duration)) throw new Error("Audio could not be decoded.");
    const channels = Array.from({ length: numberOfChannels }, (_, i) => decoded.getChannelData(i));
    const step = Math.max(1, Math.floor(sampleRate / 1000));
    let peak = 0;
    const windowSamples = Math.max(1, Math.floor(sampleRate / 4));
    const levels: number[] = [];
    for (let start = 0; start < length; start += windowSamples) {
      let sum = 0, count = 0;
      for (let i = start; i < Math.min(length, start + windowSamples); i += step) {
        let frame = 0;
        for (const channel of channels) {
          const v = channel[i];
          peak = Math.max(peak, Math.abs(v));
          frame += v * v;
        }
        sum += frame / numberOfChannels;
        count++;
      }
      levels.push(count ? sum / count : 0);
    }
    // Scan every sample for an actual sample peak (not a true/intersample peak).
    for (const channel of channels) for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(channel[i]));

    // K-weighted integrated loudness estimate at 48 kHz, gated over 400ms blocks.
    // Browser resampling may vary; label this estimate, not certification-grade LUFS.
    let integratedLufs: number | null = null;
    try {
      // Avoid allocating another full-length, resampled buffer for long recordings.
      if (duration > 180) throw new Error("Long recording; loudness estimate unavailable.");
      const offline = new OfflineAudioContext(numberOfChannels, Math.ceil(duration * 48000), 48000);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      const shelf = offline.createBiquadFilter();
      shelf.type = "highshelf"; shelf.frequency.value = 1681.97; shelf.Q.value = 0.707; shelf.gain.value = 4;
      const highpass = offline.createBiquadFilter();
      highpass.type = "highpass"; highpass.frequency.value = 38.14; highpass.Q.value = 0.5;
      source.connect(shelf).connect(highpass).connect(offline.destination);
      source.start();
      const weighted = await offline.startRendering();
      const block = 19200, hop = 4800;
      const blocks: number[] = [];
      const data = Array.from({ length: weighted.numberOfChannels }, (_, i) => weighted.getChannelData(i));
      for (let offset = 0; offset + block <= weighted.length; offset += hop) {
        let sum = 0;
        for (const channel of data) {
          let energy = 0;
          for (let i = offset; i < offset + block; i += 4) energy += channel[i] * channel[i];
          sum += energy * 4 / block;
        }
        blocks.push(sum);
      }
      const loudness = (power: number) => -0.691 + 10 * Math.log10(power);
      const aboveAbsolute = blocks.filter(power => power > 0 && loudness(power) > -70);
      if (aboveAbsolute.length) {
        const mean = aboveAbsolute.reduce((a, b) => a + b, 0) / aboveAbsolute.length;
        const relative = loudness(mean) - 10;
        const gated = aboveAbsolute.filter(power => loudness(power) > relative);
        if (gated.length) integratedLufs = Math.round(loudness(gated.reduce((a, b) => a + b, 0) / gated.length) * 10) / 10;
      }
    } catch {
      // Memory-constrained browsers still provide peak and level-change positions.
    }

    const boundaries = [0];
    for (let i = 8; i < levels.length - 8 && boundaries.length < 6; i += 4) {
      const before = levels.slice(i - 8, i).reduce((a, b) => a + b, 0) / 8;
      const after = levels.slice(i, i + 8).reduce((a, b) => a + b, 0) / 8;
      if (before > 1e-7 && after > 1e-7 && Math.abs(10 * Math.log10(after / before)) >= 5 && i / 4 - boundaries[boundaries.length - 1] >= 10 && duration - i / 4 >= 10) boundaries.push(i / 4);
    }
    const sections = boundaries.map((startSec, i) => ({
      label: `Segment ${i + 1}`, startSec, endSec: boundaries[i + 1] ?? duration,
      note: i === 0 ? "Opening level segment (measured audio)." : "Estimated boundary at a sustained level change; musical role unverified.",
    }));
    return {
      source: "browser-dsp", durationSeconds: duration,
      samplePeakDbfs: Math.round(20 * Math.log10(Math.max(peak, 1e-7)) * 10) / 10,
      integratedLufs, energy: null, bpm: null, musicalKey: null,
      loudnessImpression: "Not assessed", vocalPresence: "Not measured", instrumentation: [],
      productionNotes: "Measured sample peak, estimated integrated loudness and level-change boundaries in the browser. No semantic listening performed.", sections,
    };
  } finally { await context.close().catch(() => {}); }
}