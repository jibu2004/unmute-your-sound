/** Browser tab audio capture (e.g. BandLab) → WAV File for the existing DSP pipeline. */
export const MAX_CAPTURE_SECONDS = 110; // keeps the 16-bit stereo WAV under the 20 MB analysis limit

export type TabCapture = { stop: () => Promise<File>; cancel: () => void; level: () => number; stream: MediaStream };

export function tabCaptureSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== "undefined";
}

export async function startTabCapture(onEnded: () => void): Promise<TabCapture> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true } as DisplayMediaStreamOptions);
  const audioTracks = stream.getAudioTracks();
  if (!audioTracks.length) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error("No tab audio was shared. Pick a browser tab and tick “Share tab audio”.");
  }
  stream.getVideoTracks().forEach((t) => t.stop());
  const audioStream = new MediaStream(audioTracks);
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(audioStream);
  const an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
  const buf = new Float32Array(an.fftSize);
  const rec = new MediaRecorder(audioStream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  audioTracks[0].addEventListener("ended", onEnded);
  rec.start(1000);
  const cleanup = () => { audioTracks.forEach((t) => t.stop()); void ctx.close(); };
  return {
    stream: audioStream,
    level: () => { an.getFloatTimeDomainData(buf); let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v)); return p; },
    cancel: () => { if (rec.state !== "inactive") rec.stop(); cleanup(); },
    stop: () => new Promise<File>((resolve, reject) => {
      rec.onstop = async () => {
        cleanup();
        try {
          const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
          const dec = new AudioContext();
          const audio = await dec.decodeAudioData(await blob.arrayBuffer());
          void dec.close();
          if (audio.duration < 5) throw new Error("Capture was too short — record at least 5 seconds.");
          resolve(new File([toWav(audio, MAX_CAPTURE_SECONDS)], `tab-capture-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.wav`, { type: "audio/wav" }));
        } catch (e) { reject(e instanceof Error ? e : new Error("Couldn't read the captured audio.")); }
      };
      if (rec.state !== "inactive") rec.stop(); else rec.onstop?.(new Event("stop"));
    }),
  };
}

export function toWav(b: AudioBuffer, maxSeconds = Infinity): Blob {
  const ch = Math.min(2, b.numberOfChannels), sr = b.sampleRate;
  const n = Math.min(b.length, Math.floor(maxSeconds * sr));
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); w(8, "WAVE"); w(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, sr, true);
  out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, "data"); out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => b.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, data[c][i])); out.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
  return new Blob([out.buffer], { type: "audio/wav" });
}
