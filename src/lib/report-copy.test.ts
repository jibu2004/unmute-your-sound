import { describe, it, expect } from "vitest";
import { plainText } from "./analysis.server";
import { keyLabel } from "@/components/PhaseOneDiagnostic";

describe("report copy rules", () => {
  it("translates leaked flag variables", () => {
    const t = plainText("Because flag_clipping_risk of 1 and global_track_dna show it");
    expect(t).not.toMatch(/flag_|global_track_dna|of 1/);
    expect(t).toContain("clipping risk");
  });
  it("labels keys under 50% confidence as modal", () => {
    expect(keyLabel("D major", 38)).toBe("D Modal · 38% (Modal / Low Conf.)");
  });
  it("keeps confident keys as-is", () => {
    expect(keyLabel("F minor", 72)).toBe("F minor · 72%");
  });
});
