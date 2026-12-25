import { describe, expect, it } from "vitest";
import { unsentDayStrings } from "./unsent-day";

describe("unsentDayStrings", () => {
  it("says how many wait, in the language of the screen", () => {
    expect(unsentDayStrings("en").waiting(1)).toContain("1 entry on this phone is");
    expect(unsentDayStrings("en").waiting(3)).toContain("3 entries on this phone are");
    for (const lang of ["am", "om"]) {
      expect(unsentDayStrings(lang).waiting(3)).toContain("3");
      expect(unsentDayStrings(lang).why).not.toBe(unsentDayStrings("en").why);
    }
  });

  it("falls back to English", () => {
    expect(unsentDayStrings("xx")).toBe(unsentDayStrings("en"));
  });
});
