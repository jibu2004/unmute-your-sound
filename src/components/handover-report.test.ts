import { describe, it, expect } from "vitest";
import { readPeak, readLoudness, readCrest } from "./HandoverReport";
describe("handover readings", () => {
  it("flags true peak above 0 dBTP as clipping risk", () => { expect(readPeak(0.6).tone).toBe("risk"); expect(readPeak(-1.5).tone).toBe("ok"); });
  it("flags loudness louder than -9 LUFS", () => { expect(readLoudness(-8).tone).toBe("warn"); expect(readLoudness(-14).tone).toBe("ok"); });
  it("flags crest under 7 dB as squashed", () => { expect(readCrest(5).label).toBe("Squashed"); });
  it("leaves unmeasured values unmeasured", () => { expect(readPeak(null).tone).toBe("none"); });
});
