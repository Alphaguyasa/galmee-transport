import { describe, expect, it } from "vitest";
import { fuelByBus, fuelCreep, fuelVerdict, judgeFills, median, pctAbove, suggestCost, weeklyLitres, type FuelFill } from "./fuel";

const fill = (n: number, day: string, over: Partial<FuelFill> = {}): FuelFill => ({
  id: String(n), busId: "a", day, createdAt: `${day}T0${n % 10}:00:00Z`, litres: 50, cost: 5000, odoKm: null, station: null, note: null,
  km: null, litresPer100: null, birrPerKm: null, rate: 20, rateKind: "l100", ...over,
});

describe("median", () => {
  it("takes the middle", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe("judgeFills", () => {
  const five = [1, 2, 3, 4, 5].map((n) => fill(n, `2026-12-0${n}`));
  it("flags a fill more than 25% above the bus's usual, newest first", () => {
    const [last, ...rest] = judgeFills([...five, fill(6, "2026-12-06", { rate: 25.1 })]);
    expect(last).toMatchObject({ id: "6", usual: 20, flagged: true, abovePct: 26 });
    expect(rest.every((f) => !f.flagged)).toBe(true);
    expect(judgeFills([...five, fill(6, "2026-12-06", { rate: 25 })])[0].flagged).toBe(false);
  });
  it("never flags before five earlier fills", () => {
    expect(judgeFills([...five.slice(1), fill(6, "2026-12-06", { rate: 90 })])[0]).toMatchObject({ usual: null, flagged: false, abovePct: null });
  });
  it("compares only the same kind of rate, in the 30 days before", () => {
    expect(judgeFills([...five, fill(6, "2026-12-06", { rate: 90, rateKind: "lpd" })])[0].flagged).toBe(false);
    expect(judgeFills([...five, fill(6, "2027-01-20", { rate: 90 })])[0].flagged).toBe(false);
  });
});

describe("fuelByBus", () => {
  it("adds litres and birr, and takes birr per km only from fills with a distance", () => {
    const m = fuelByBus([fill(1, "2026-12-01"), fill(2, "2026-12-02", { km: 250, cost: 5500 }), fill(3, "2026-12-02", { busId: "b", cost: 100.105 })]);
    expect(m.get("a")).toEqual({ busId: "a", fills: 2, litres: 100, cost: 10500, km: 250, birrPerKm: 22 });
    expect(m.get("b")).toMatchObject({ fills: 1, km: 0, birrPerKm: null });
  });
});

describe("weeklyLitres", () => {
  it("puts each fill in its week and drops older and later ones", () => {
    const w = weeklyLitres([{ day: "2026-12-22", litres: 10 }, { day: "2026-12-16", litres: 5 }, { day: "2026-12-15", litres: 7 }, { day: "2026-10-01", litres: 99 }, { day: "2026-12-30", litres: 99 }], "2026-12-22", 3);
    expect(w).toEqual([0, 7, 15]);
  });
});

describe("small helpers", () => {
  it("reads the server's answer without trusting its shape", () => {
    expect(fuelVerdict({ id: "x", flagged: true, median: "20.5", this_rate: 31, rate_kind: "l100" })).toEqual({ flagged: true, rate: 31, usual: 20.5 });
    expect(fuelVerdict(null)).toEqual({ flagged: false, rate: null, usual: null });
  });
  it("suggests the birr at the last price per litre", () => {
    expect(suggestCost(60, { litres: 50, cost: 5000 })).toBe(6000);
    expect(suggestCost(60, null)).toBeNull();
    expect(suggestCost(NaN, { litres: 50, cost: 5000 })).toBeNull();
  });
  it("gives a percent only when above the usual", () => {
    expect(pctAbove(26, 20)).toBe(30);
    expect(pctAbove(20, 20)).toBeNull();
    expect(pctAbove(null, 20)).toBeNull();
  });
});

describe("fuelCreep", () => {
  const today = "2026-12-22";
  const day = (ago: number) => new Date(Date.parse(today) - ago * 86_400_000).toISOString().slice(0, 10);
  const run = (l100: number, agos: number[]) => agos.map((a, i) => fill(i, day(a), { id: `${l100}-${a}`, km: 250, litres: (l100 * 250) / 100, litresPer100: l100, cost: l100 * 250 }));
  const before = run(24, [35, 45, 55, 65, 75, 85, 95, 110]);

  it("sees a slow rise that no single fill shows, and what it cost", () => {
    // 4 fills x 250 km x 4 L per 100 km more = 40 L, at 100 birr a litre.
    expect(fuelCreep([...before, ...run(28, [1, 8, 15, 29])], today)).toEqual({ now: 28, before: 24, pct: 17, litres: 40, cost: 4000 });
  });
  it("stays quiet up to 10%, with too few fills, and without distances", () => {
    expect(fuelCreep([...before, ...run(26.4, [1, 8, 15, 29])], today)).toBeNull();
    expect(fuelCreep([...before, ...run(28, [1, 8, 15])], today)).toBeNull();
    expect(fuelCreep([...before.slice(1), ...run(28, [1, 8, 15, 29])], today)).toBeNull();
    expect(fuelCreep([...before, ...run(28, [1, 8, 15, 29]).map((f) => ({ ...f, km: null, litresPer100: null }))], today)).toBeNull();
  });
  it("is not moved by one bad fill or by fills older than the 90 days before", () => {
    expect(fuelCreep([...before, ...run(24, [1, 8, 15]), ...run(60, [20])], today)).toBeNull();
    expect(fuelCreep([...run(24, [121, 130, 140, 150, 160, 170, 180, 190]), ...run(28, [1, 8, 15, 29])], today)).toBeNull();
  });
});
