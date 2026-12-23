import { describe, expect, it } from "vitest";
import { plainTyped, typedNumber } from "./typed-number";

describe("typedNumber", () => {
  it.each([
    ["1250", 1250], ["1,250", 1250], ["1,250.50", 1250.5], ["12,500,000", 12_500_000], [" 1 250 ", 1250],
    ["12,5", 12.5], ["47,50", 47.5], ["0,5", 0.5], ["47.5", 47.5], ["0", 0],
  ])("reads %s as %d", (text, n) => expect(typedNumber(text)).toBe(n));
  it.each(["", " ", "12,5000", "1,25,000", "1.250.50", "1,250,5", "-5", "abc", "12.345", "1e5", "0,125"])("does not guess %s", (text) => expect(typedNumber(text)).toBeNull());
  it("allows more decimals where a scale shows them", () => {
    expect(typedNumber("12.125", 3)).toBe(12.125);
    expect(typedNumber("0,125", 3)).toBe(0.125);
  });
});

describe("plainTyped", () => {
  it("gives a schema plain text, and leaves junk and other values as they are", () => {
    expect(plainTyped("1,250.50")).toBe("1250.50");
    expect(plainTyped("12,5")).toBe("12.5");
    expect([plainTyped(""), plainTyped("5 kg"), plainTyped(7), plainTyped(null)]).toEqual(["", "5 kg", 7, null]);
  });
});
