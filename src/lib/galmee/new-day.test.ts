import { describe, expect, it } from "vitest";
import { hasTyped, isLeaving, isStale } from "./new-day";

const at = (iso: string) => Date.parse(iso);

describe("isStale", () => {
  it("is a page left in the evening and opened in the morning", () => {
    expect(isStale(at("2026-12-25T20:10:00+03:00"), at("2026-12-26T07:30:00+03:00"))).toBe(true);
  });
  it("goes by midnight in Addis Ababa, not in London", () => {
    expect(isStale(at("2026-12-25T21:30:00+03:00"), at("2026-12-26T00:30:00+03:00"))).toBe(true);
    expect(isStale(at("2026-12-26T01:00:00+03:00"), at("2026-12-26T04:30:00+03:00"))).toBe(false);
  });
  it("leaves somebody alone who works past midnight", () => {
    expect(isStale(at("2026-12-25T23:50:00+03:00"), at("2026-12-26T00:05:00+03:00"))).toBe(false);
  });
  it("leaves a long pause within one day alone", () => {
    expect(isStale(at("2026-12-25T08:00:00+03:00"), at("2026-12-25T17:00:00+03:00"))).toBe(false);
  });
});

describe("isLeaving", () => {
  const now = at("2026-12-26T07:30:00+03:00");
  it("is a page on its way to another one", () => {
    expect(isLeaving(null, now)).toBe(false);
    expect(isLeaving(now - 5_000, now)).toBe(true);
  });
  it("is over when the page is still there, after a text message or a download", () => {
    expect(isLeaving(at("2026-12-25T20:10:00+03:00"), now)).toBe(false);
  });
});

describe("hasTyped", () => {
  it("is only what still stands in a form", () => {
    expect(hasTyped([])).toBe(false);
    expect(hasTyped([{ isConnected: true, value: "  " }])).toBe(false);
    expect(hasTyped([{ isConnected: false, value: "1200" }])).toBe(false);
    expect(hasTyped([{ isConnected: true, value: "" }, { isConnected: true, value: "1200" }])).toBe(true);
  });
});
