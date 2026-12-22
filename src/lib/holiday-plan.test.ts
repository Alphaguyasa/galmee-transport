import { describe, expect, it } from "vitest";
import { holidayPlan, lastYearDay, travelHolidays, type PlanDeparture } from "./holiday-plan";

const dep = (day: string, over: Partial<PlanDeparture> = {}): PlanDeparture => ({ routeId: "r1", origin: "Shashamane", destination: "Hawassa", day, seats: 45, sold: 45, status: "arrived", ...over });
const base = { holiday: "2027-01-07", lastHoliday: "2026-01-07", today: "2026-12-22", lastYear: [], now: [], usual: [], usualDays: 28 };

describe("travelHolidays", () => {
  it("lists days off people travel for, soonest first", () => {
    expect(travelHolidays("2026-12-22", 90).map((h) => h.code)).toEqual(["genna", "timket", "adwa", "eid_al_fitr"]);
  });
  it("leaves Good Friday to Easter and skips the start of Lent", () => {
    const codes = travelHolidays("2027-03-01", 90).map((h) => h.code);
    expect(codes).toContain("fasika");
    expect(codes).not.toContain("siklet");
    expect(codes).not.toContain("abiy_tsom");
  });
  it("finds last year's feast by its own date", () => {
    expect(lastYearDay("fasika", "2027-05-02")).toBe("2026-04-12");
    expect(lastYearDay("eid_al_fitr", "2025-03-30")).toBeNull();
  });
});

describe("holidayPlan", () => {
  it("counts the trips still missing against last year's same day", () => {
    const lastYear = [dep("2026-01-05"), dep("2026-01-05"), dep("2026-01-05", { sold: 20 }), dep("2026-01-05", { status: "cancelled" })];
    const now = [dep("2027-01-05", { sold: 0, status: "scheduled" })];
    const [r] = holidayPlan({ ...base, lastYear, now, usual: Array.from({ length: 56 }, () => dep("2026-12-01")) });
    // 110 passengers in buses of 45 is 3 trips; one is on the board.
    expect(r.days.find((d) => d.offset === -2)).toEqual({ offset: -2, day: "2027-01-05", last: { trips: 3, sold: 110, full: 81 }, trips: 1, missing: 2 });
    expect(r).toMatchObject({ missing: 2, usualTrips: 2 });
    expect(r.days).toHaveLength(7);
  });
  it("does not ask for more than last year's passengers need", () => {
    const [r] = holidayPlan({ ...base, lastYear: [dep("2026-01-08", { sold: 10 }), dep("2026-01-08", { sold: 10 })], now: [dep("2027-01-08", { sold: 0 })] });
    expect(r.days.find((d) => d.offset === 1)?.missing).toBe(0);
  });
  it("says nothing about missing trips without last year", () => {
    const [r] = holidayPlan({ ...base, lastHoliday: null, now: [dep("2027-01-07")] });
    expect(r.days.every((d) => d.last === null && d.missing === null)).toBe(true);
    expect(r).toMatchObject({ missing: 0, usualTrips: null });
  });
  it("leaves out days already past and puts the route that needs most first", () => {
    const lastYear = [dep("2026-01-07"), dep("2026-01-08", { routeId: "r2", destination: "Dodola" }), dep("2026-01-09", { routeId: "r2", destination: "Dodola" })];
    const plan = holidayPlan({ ...base, today: "2027-01-07", lastYear });
    expect(plan.map((r) => r.destination)).toEqual(["Dodola", "Hawassa"]);
    expect(plan[0].days.map((d) => d.offset)).toEqual([0, 1, 2, 3]);
  });
});
