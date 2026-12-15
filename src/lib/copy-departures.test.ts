import { describe, expect, it } from "vitest";
import { planCopy } from "./copy-departures";

const d = (routeId: string, vehicleId: string, time: string, status = "arrived", driverId: string | null = "drv") => ({ routeId, vehicleId, driverId, time, fare: 250, status });

describe("planCopy", () => {
  it("plans the earlier day's departures at the same times, earliest first, Addis time", () => {
    expect(planCopy([d("r1", "b2", "08:30"), d("r1", "b1", "06:00", "arrived", null)], [], "2026-12-16")).toEqual([
      { route: "r1", vehicle: "b1", driver: "", departsAt: "2026-12-16T06:00:00+03:00", fare: 250 },
      { route: "r1", vehicle: "b2", driver: "drv", departsAt: "2026-12-16T08:30:00+03:00", fare: 250 },
    ]);
  });

  it("skips cancelled trips and ones the new day already has", () => {
    const plan = planCopy(
      [d("r1", "b1", "06:00"), d("r1", "b2", "08:30", "cancelled"), d("r2", "b3", "07:00"), d("r2", "b3", "07:00")],
      [d("r1", "b1", "06:00", "scheduled"), d("r9", "b9", "09:00", "cancelled")],
      "2026-12-16",
    );
    expect(plan.map((p) => p.departsAt.slice(11, 16))).toEqual(["07:00"]);
  });
});
