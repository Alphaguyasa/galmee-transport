import { describe, expect, it } from "vitest";
import { shortHistory, type DayLine } from "./short-history";

const line = (day: string, id: string, label: string, expected: number, handed: number, kind: "seller" | "vehicle" = "seller"): DayLine => ({
  day, kind, id, label, expected, handed, short: expected - handed,
});

describe("shortHistory", () => {
  it("adds up each seller's days and counts the short ones", () => {
    const rows = shortHistory([
      line("2026-12-01", "s1", "Abebe", 3000, 3000),
      line("2026-12-02", "s1", "Abebe", 2500, 2300),
      line("2026-12-03", "s1", "Abebe", 1000, 1100), // handed in more
      line("2026-12-02", "s2", "Hana", 4000, 3900),
      line("2026-12-03", "s2", "Hana", 4000, 3950),
      line("2026-12-03", "b1", "Bus 04", 1200, 1200, "vehicle"),
    ]);
    expect(rows.map((r) => [r.label, r.days, r.shortDays, r.expected, r.handed, r.short])).toEqual([
      ["Hana", 2, 2, 8000, 7850, 150],
      ["Abebe", 3, 1, 6500, 6400, 100],
      ["Bus 04", 1, 0, 1200, 1200, 0],
    ]);
    expect(rows[1].history.map((h) => h.day)).toEqual(["2026-12-03", "2026-12-02", "2026-12-01"]);
  });

  it("keeps a seller and a bus with the same id apart, and counts santim rounding as even", () => {
    const rows = shortHistory([line("2026-12-01", "x", "Same", 100, 99.999), line("2026-12-01", "x", "Same", 100, 100, "vehicle")]);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.shortDays === 0)).toBe(true);
  });
});
