type Section = { label: string; startSec: number; endSec: number; note: string; bands?: { sub: number; bass: number; mid: number; high: number } | null };

const NOTE = "Estimated arrangement block (browser fallback anchored to the detected hook and tempo grid); musical role not confirmed.";

/**
 * When a saved report has fewer than 3 sections (legacy single "Segment 1"), split the track
 * into a typical song layout aligned so the first Chorus starts at the measured hook window.
 */
export function ensureArrangement(sections: Section[], duration: number, hookStart?: number | null, hookEnd?: number | null, bpm?: number | null): Section[] {
  if (sections.length >= 3 || duration < 40) return sections;
  const bar = bpm && bpm >= 40 && bpm <= 250 ? (4 * 60) / bpm : 2;
  const snap = (t: number) => Math.round(t / bar) * bar;
  const chorusLen = hookStart != null && hookEnd != null && hookEnd > hookStart ? Math.max(8 * bar, hookEnd - hookStart) : duration * 0.13;
  let c1 = hookStart != null && hookStart > duration * 0.08 && hookStart < duration * 0.6 ? hookStart : duration * 0.22;
  c1 = snap(c1);
  const intro = snap(Math.min(Math.max(bar * 4, c1 * 0.3), c1 - bar * 4));
  const post = duration - (c1 + chorusLen);
  // After chorus 1: Verse 2, Chorus 2, Bridge, Chorus 3, Outro (proportions of the remainder).
  const parts = [["Verse 2", 0.24], ["Chorus 2", 0], ["Bridge", 0.2], ["Chorus 3", 0], ["Outro", 0.14]] as const;
  const fixed = chorusLen * 2;
  const flexTotal = 0.24 + 0.2 + 0.14;
  const raw: [string, number][] = [["Intro", 0], ["Verse 1", intro], ["Chorus / Hook", c1]];
  let t = c1 + chorusLen;
  if (post < fixed + 20) {
    // Short track: Verse 2, Chorus 2, Outro.
    raw.push(["Verse 2", snap(t)]); t += Math.max(bar * 4, (post - chorusLen) * 0.6);
    raw.push(["Chorus 2", snap(t)]); t += chorusLen;
    if (duration - t > bar * 2) raw.push(["Outro", snap(t)]);
  } else {
    for (const [label, w] of parts) { raw.push([label, snap(t)]); t += w ? ((post - fixed) * w) / flexTotal : chorusLen; }
  }
  const starts = raw.filter(([, s], i, a) => s < duration - 2 && (i === 0 || s - a[i - 1][1] >= bar * 2));
  return starts.map(([label, startSec], i) => ({ label, startSec: Math.max(0, startSec), endSec: starts[i + 1]?.[1] ?? duration, note: NOTE, bands: null }));
}

/**
 * Refine boundaries: within ±2 bars of each boundary, pick the bar-grid position with the largest
 * envelope change (flux proxy for fills/downbeats), so cuts land on bar lines at real energy shifts.
 */
export function refineBoundaries(sections: Section[], envelope: number[], duration: number, bpm?: number | null): Section[] {
  if (sections.length < 2 || duration <= 0) return sections;
  const bar = bpm && bpm >= 40 && bpm <= 250 ? (4 * 60) / bpm : 2;
  const n = envelope.length;
  const at = (t: number) => (n ? envelope[Math.max(0, Math.min(n - 1, Math.floor((t / duration) * n)))] : 0);
  const flux = (t: number) => {
    const w = Math.max(bar, duration / Math.max(1, n));
    let before = 0, after = 0;
    for (let k = 1; k <= 4; k++) { before += at(t - (w * k) / 4); after += at(t + (w * (k - 1)) / 4); }
    return Math.abs(after - before);
  };
  const starts = sections.map(s => s.startSec);
  for (let i = 1; i < starts.length; i++) {
    const base = Math.round(starts[i] / bar) * bar;
    let best = base, score = -1;
    if (n) for (let k = -2; k <= 2; k++) { const t = base + k * bar; if (t <= starts[i - 1] + bar || t >= duration - bar) continue; const f = flux(t); if (f > score) { score = f; best = t; } }
    starts[i] = Math.max(starts[i - 1] + bar, best);
  }
  return sections.map((s, i) => ({ ...s, startSec: starts[i], endSec: starts[i + 1] ?? s.endSec }));
}

export function barLength(bpm?: number | null) { return bpm && bpm >= 40 && bpm <= 250 ? (4 * 60) / bpm : 2; }
