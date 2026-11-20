import { describe, it, expect } from "vitest";
import { generateSolo, parseKey, soloToMidi, renderTab } from "./solo-architect";

describe("solo architect", () => {
  it("parses keys", () => {
    expect(parseKey("F minor")).toEqual({ pc: 5, minor: true });
    expect(parseKey("Bb major")).toEqual({ pc: 10, minor: false });
  });
  it("keeps every note in the measured key's pentatonic scale", () => {
    for (const level of ["beginner", "blues", "shred"] as const) {
      const s = generateSolo({ key: "A minor", bpm: 120, level, seed: 7 });
      const allowed = new Set([9, 0, 2, 4, 7]);
      for (const n of s.notes) expect(allowed.has((n.midi - (n.tech === "b" ? 2 : 0)) % 12)).toBe(true);
      expect(s.notes.reduce((t, n) => Math.max(t, n.start + n.dur), 0)).toBeCloseTo(16);
    }
  });
  it("puts A minor box 1 at fret 5 and ends on the root", () => {
    const s = generateSolo({ key: "A minor", bpm: 120, level: "beginner", seed: 3 });
    expect(s.boxFret).toBe(5);
    expect(s.notes[s.notes.length - 1].midi % 12).toBe(9);
  });
  it("doubles half-time tempo and writes a valid MIDI header", () => {
    const s = generateSolo({ key: "E minor", bpm: 60, level: "shred" });
    expect(s.bpm).toBe(120);
    expect(Array.from(soloToMidi(s).slice(0, 4))).toEqual([0x4d, 0x54, 0x68, 0x64]);
    expect(renderTab(s)).toHaveLength(4);
  });
});
