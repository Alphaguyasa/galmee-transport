import { describe, expect, it } from "vitest";
import { parseAmount } from "./csv";

describe("parseAmount", () => {
  it("reads amounts as spreadsheets write them", () => {
    expect(["1,250.50", "1 250", "850 ብር", "Br 90", "45,5", "Br 45,50"].map((v) => parseAmount(v, null))).toEqual([1250.5, 1250, 850, 90, 45.5, 45.5]);
    expect(parseAmount("", 0)).toBe(0);
  });
  it("does not guess", () => {
    expect(["-5", "abc", "1,2500", "=1+1"].map((v) => parseAmount(v, 0))).toEqual([null, null, null, null]);
  });
});
