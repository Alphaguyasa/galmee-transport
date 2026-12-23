import { describe, expect, it } from "vitest";
import { changeFor, likelyGiven, parseGiven } from "./cash-change";

describe("change at the till", () => {
  it("reads what is typed", () => {
    expect(parseGiven("500")).toBe(500);
    expect(parseGiven("1,000")).toBe(1000);
    expect(parseGiven(" 47.5 ")).toBe(47.5);
    for (const bad of ["", "abc", "-5", "1.234", "5 birr"]) expect(parseGiven(bad), bad).toBeNull();
  });

  it("gives back to the santim, or says what is missing", () => {
    expect(changeFor(47.7, 50)).toEqual({ back: 2.3 });
    expect(changeFor(0.3, 1)).toEqual({ back: 0.7 });
    expect(changeFor(100, 100)).toEqual({ back: 0 });
    expect(changeFor(120.5, 100)).toEqual({ missing: 20.5 });
    expect(changeFor(120, null)).toBeNull();
    expect(changeFor(0, 50)).toBeNull();
  });

  it("offers the next round sums, never the exact amount or a pile of tens", () => {
    expect(likelyGiven(47.5)).toEqual([50, 100, 200, 500]);
    expect(likelyGiven(230)).toEqual([250, 300, 400, 500]);
    expect(likelyGiven(100)).toEqual([200, 500]);
    expect(likelyGiven(1720)).toEqual([1750, 1800, 2000]);
    expect(likelyGiven(0)).toEqual([]);
  });
});
