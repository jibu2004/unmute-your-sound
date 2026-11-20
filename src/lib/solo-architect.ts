/**
 * Solo Architect: deterministic music-theory solo generator. Notes come from the
 * measured key/mode and BPM — never from AI — so every note is in key and playable.
 */
export type SoloLevel = "beginner" | "blues" | "shred";
export type Tech = "b" | "h" | "p" | "/" | "~";
export type SoloNote = { string: number; fret: number; start: number; dur: number; midi: number; tech?: Tech };
export type Solo = { key: string; root: string; scaleName: string; boxFret: number; bpm: number; bars: number; level: SoloLevel; notes: SoloNote[]; tips: string[] };

export const STRING_NAMES = ["E", "A", "D", "G", "B", "e"] as const; // index 0 = low E
const OPEN = [40, 45, 50, 55, 59, 64];
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT: Record<string, string> = { Db: "C#", Eb: "D#", Gb: "F#", Ab: "G#", Bb: "A#" };
// Minor pentatonic box 1 offsets from root fret, low E → high e
const BOX: number[][] = [[0, 3], [0, 2], [0, 2], [0, 2], [0, 3], [0, 3]];

export function parseKey(k: string | null | undefined): { pc: number; minor: boolean } | null {
  const m = k?.trim().match(/^([A-G])([#b]?)\s*(major|minor|maj|min|m)?/i);
  if (!m) return null;
  let n = m[1].toUpperCase() + (m[2] || "");
  n = FLAT[n] ?? n;
  const pc = NAMES.indexOf(n);
  if (pc < 0) return null;
  return { pc, minor: !m[3] || /^m(in(or)?)?$/i.test(m[3]) };
}

function rng(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

export function generateSolo(opts: { key: string | null; bpm: number | null; level: SoloLevel; seed?: number; bars?: number }): Solo {
  const parsed = parseKey(opts.key) ?? { pc: 4, minor: true };
  const minorPc = parsed.minor ? parsed.pc : (parsed.pc + 9) % 12; // major pentatonic = relative minor box
  let boxFret = (minorPc - 4 + 12) % 12; if (boxFret < 5) boxFret += 12;
  let bpm = Math.round(opts.bpm ?? 100); while (bpm < 70) bpm *= 2; while (bpm > 180) bpm /= 2; bpm = Math.round(bpm);
  const bars = opts.bars ?? 4;
  const pos = BOX.flatMap((offs, s) => offs.map((o) => ({ string: s, fret: boxFret + o, midi: OPEN[s] + boxFret + o }))).sort((a, b) => a.midi - b.midi);
  const rootIdx = pos.map((p, i) => ((p.midi % 12) === parsed.pc ? i : -1)).filter((i) => i >= 0);
  const r = rng(opts.seed ?? 1);
  const notes: SoloNote[] = [];
  const step = opts.level === "beginner" ? [1, 1, 0.5, 2] : opts.level === "blues" ? [0.5, 0.5, 1, 0.25] : [0.25];
  let idx = rootIdx[Math.floor(rootIdx.length / 2)] ?? 5;
  for (let bar = 0; bar < bars; bar++) {
    let t = bar * 4;
    const last = bar === bars - 1;
    if (opts.level === "shred" && bar % 2 === 1 && !last) {
      // descending 4-note sequence run
      let top = pos.length - 1 - Math.floor(r() * 3);
      for (let g = 0; g < 4; g++) for (let k = 0; k < 4; k++) {
        const p = pos[Math.max(0, top - g - k)];
        notes.push({ ...p, start: t, dur: 0.25, tech: k === 1 && p.string === pos[Math.max(0, top - g)].string ? "p" : undefined }); t += 0.25;
      }
      continue;
    }
    while (t < bar * 4 + 4 - 1e-6) {
      const end = bar * 4 + 4;
      if (last && end - t <= 2) { // resolve to root with vibrato
        const ri = rootIdx.reduce((a, b) => (Math.abs(b - idx) < Math.abs(a - idx) ? b : a), rootIdx[0] ?? idx);
        notes.push({ ...pos[ri], start: t, dur: end - t, tech: "~" }); break;
      }
      let d = step[Math.floor(r() * step.length)]; if (t + d > end) d = end - t;
      const move = opts.level === "beginner" ? Math.floor(r() * 3) - 1 : Math.floor(r() * 5) - 2;
      const prev = pos[idx];
      idx = Math.max(0, Math.min(pos.length - 1, idx + (move === 0 && opts.level !== "beginner" ? 1 : move)));
      if (Math.abs(t - bar * 4) < 1e-6 && opts.level === "beginner" && rootIdx.length) idx = rootIdx.reduce((a, b) => (Math.abs(b - idx) < Math.abs(a - idx) ? b : a));
      const p = pos[idx];
      let tech: Tech | undefined;
      if (opts.level !== "beginner" && p.string === prev.string && p.fret !== prev.fret && notes.length) tech = p.fret > prev.fret ? "h" : "p";
      if (opts.level === "blues" && d >= 1 && p.string === 3 && p.fret === boxFret + 2) tech = "b";
      if (opts.level === "blues" && !tech && r() < 0.12 && p.string === prev.string && Math.abs(p.fret - prev.fret) >= 2) tech = "/";
      notes.push({ ...p, start: t, dur: d, midi: p.midi + (tech === "b" ? 2 : 0), tech });
      t += d;
    }
  }
  const root = NAMES[parsed.pc];
  const scaleName = parsed.minor ? `${root} minor pentatonic` : `${root} major pentatonic`;
  const tips = [
    `Every note sits in ${scaleName} (box 1 at fret ${boxFret}${parsed.minor ? "" : `, shared with ${NAMES[minorPc]} minor`}).`,
    `Land phrases on ${root} — the root — for the strongest resolution.`,
    opts.level === "beginner" ? "Play it slowly at 50% first; add vibrato (~) on long notes." : opts.level === "blues" ? "Bends (b) go up a whole step: check pitch against the next fret up." : "Use strict alternate picking; loop each bar at 50% before full speed.",
  ];
  return { key: opts.key ?? "E minor (assumed)", root, scaleName, boxFret, bpm, bars, level: opts.level, notes, tips };
}

/** Text tablature, one block per bar, 16th-note grid. */
export function renderTab(s: Solo): string[] {
  const out: string[] = [];
  for (let bar = 0; bar < s.bars; bar++) {
    const cols = 16; const w = 4;
    const lines = STRING_NAMES.map(() => Array(cols * w).fill("-"));
    for (const n of s.notes.filter((x) => x.start >= bar * 4 && x.start < bar * 4 + 4)) {
      const c = Math.round((n.start - bar * 4) * 4) * w;
      const txt = (n.tech === "h" || n.tech === "p" || n.tech === "/" ? n.tech : "") + n.fret + (n.tech === "b" ? `b${n.fret + 2}` : n.tech === "~" ? "~" : "");
      txt.split("").forEach((ch, i) => { if (c + i < cols * w) lines[n.string][c + i] = ch; });
    }
    out.push(STRING_NAMES.map((_, i) => 5 - i).map((si) => `${STRING_NAMES[si]}|${lines[si].join("")}|`).join("\n"));
  }
  return out;
}

/** Standard MIDI file (format 0, 480 ppq). */
export function soloToMidi(s: Solo): Uint8Array {
  const ppq = 480; const ev: { t: number; d: number[] }[] = [];
  for (const n of s.notes) { const a = Math.round(n.start * ppq); ev.push({ t: a, d: [0x90, n.midi, 96] }, { t: a + Math.max(1, Math.round(n.dur * ppq) - 10), d: [0x80, n.midi, 0] }); }
  ev.sort((a, b) => a.t - b.t || a.d[0] - b.d[0]);
  const vlq = (v: number) => { const b = [v & 0x7f]; while ((v >>= 7)) b.unshift((v & 0x7f) | 0x80); return b; };
  const us = Math.round(60_000_000 / s.bpm);
  const trk: number[] = [0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255, 0, 0xc0, 29];
  let last = 0; for (const e of ev) { trk.push(...vlq(e.t - last), ...e.d); last = e.t; }
  trk.push(0, 0xff, 0x2f, 0);
  const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, 0, 0, 1, (ppq >> 8) & 255, ppq & 255, 0x4d, 0x54, 0x72, 0x6b, ...u32(trk.length), ...trk]);
}

/* ---------------- Whole-song guitar arrangement ---------------- */
export type GuitarRole = "intro" | "verse" | "build" | "chorus" | "solo" | "outro";
export type ArrangementPart = { label: string; role: GuitarRole; startSec: number; endSec: number; startBeat: number; bars: number; notes: SoloNote[]; idea: string };
export type GuitarArrangement = { key: string; scaleName: string; bpm: number; parts: ArrangementPart[] };

const ROLE_IDEA: Record<GuitarRole, string> = {
  intro: "Long held notes with vibrato — set the mood, leave space.",
  verse: "Sparse fills on beats 1 and 3 only, so the vocal stays clear.",
  build: "Rising eighth notes that climb into the next section.",
  chorus: "A bigger counter-melody with bends — the chorus lift.",
  solo: "The lead solo: theme, climb, peak bend, resolve on the root.",
  outro: "Slow singing notes that resolve on the root.",
};

export function roleOf(label: string): GuitarRole {
  const l = label.toLowerCase();
  if (/solo|bridge|climax|drop|break/.test(l)) return "solo";
  if (/pre|build|rise|riser/.test(l)) return "build";
  if (/chorus|hook|refrain/.test(l)) return "chorus";
  if (/intro/.test(l)) return "intro";
  if (/outro|end/.test(l)) return "outro";
  return "verse";
}

/** Normalise BPM exactly as generateSolo does so arrangement beats line up with the track. */
export function normBpm(bpm: number | null) { let b = Math.round(bpm ?? 100); while (b < 70) b *= 2; while (b > 180) b /= 2; return Math.round(b); }

export function generateArrangement(opts: { key: string | null; bpm: number | null; sections: { label: string; startSec: number; endSec: number }[]; soloLevel: SoloLevel; seed?: number }): GuitarArrangement {
  const bpm = normBpm(opts.bpm);
  const spb = 60 / bpm;
  const parts: ArrangementPart[] = [];
  opts.sections.forEach((sec, i) => {
    const role = roleOf(sec.label);
    const bars = Math.max(1, Math.floor((sec.endSec - sec.startSec) / spb / 4));
    const startBeat = Math.round(sec.startSec / spb);
    const level: SoloLevel = role === "solo" ? opts.soloLevel : role === "chorus" ? "blues" : "beginner";
    const base = generateSolo({ key: opts.key, bpm, level, bars, seed: (opts.seed ?? 1) * 31 + i });
    let notes = base.notes;
    if (role === "intro" || role === "outro") {
      notes = notes.filter((n) => Math.abs(n.start % 2) < 1e-6).map((n) => ({ ...n, dur: 2, tech: "~" as Tech }));
    } else if (role === "verse") {
      notes = notes.filter((n) => { const b = n.start % 4; return (Math.floor(n.start / 4) % 2 === 1) && (Math.abs(b) < 1e-6 || Math.abs(b - 2) < 1e-6); }).map((n) => ({ ...n, dur: Math.min(n.dur, 1.5) }));
    } else if (role === "build") {
      const asc = [...base.notes].sort((a, b) => a.midi - b.midi);
      notes = []; for (let k = 0; k < bars * 8; k++) { const p = asc[Math.min(asc.length - 1, Math.floor((k / (bars * 8)) * asc.length))]; notes.push({ ...p, start: k * 0.5, dur: 0.5, tech: undefined }); }
    }
    parts.push({ label: sec.label, role, startSec: sec.startSec, endSec: sec.endSec, startBeat, bars, notes, idea: ROLE_IDEA[role] });
  });
  const ref = generateSolo({ key: opts.key, bpm, level: "beginner" });
  return { key: ref.key, scaleName: ref.scaleName, bpm, parts };
}

/** Flatten to a single Solo (absolute beats from track start) for MIDI export. */
export function arrangementAsSolo(a: GuitarArrangement): Solo {
  const notes = a.parts.flatMap((p) => p.notes.map((n) => ({ ...n, start: n.start + p.startBeat })));
  const last = a.parts[a.parts.length - 1];
  return { key: a.key, root: "", scaleName: a.scaleName, boxFret: 0, bpm: a.bpm, bars: last ? Math.ceil((last.startBeat + last.bars * 4) / 4) : 0, level: "beginner", notes, tips: [] };
}

/** One part as a Solo (beats from part start) for tab rendering. */
export function partAsSolo(a: GuitarArrangement, p: ArrangementPart): Solo {
  return { key: a.key, root: "", scaleName: a.scaleName, boxFret: 0, bpm: a.bpm, bars: p.bars, level: "beginner", notes: p.notes, tips: [] };
}
