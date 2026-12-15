import { describe, expect, it } from "vitest";
import { driverDays } from "./driver-days";

const trip = (o: Partial<Parameters<typeof driverDays>[0][number]>) => ({
  driverId: "d1", driver: "Gemechu", day: "2026-12-14", departsAt: "2026-12-14T03:00:00Z", departedAt: null, arrivedAt: null, status: "arrived", ...o,
});

describe("driverDays", () => {
  it("spans first departure to last arrival per driver and day, flags over 14 hours", () => {
    const rows = driverDays([
      trip({ departedAt: "2026-12-14T02:50:00Z", arrivedAt: "2026-12-14T07:00:00Z" }),
      trip({ departsAt: "2026-12-14T09:00:00Z", departedAt: "2026-12-14T09:10:00Z", arrivedAt: "2026-12-14T17:20:00Z" }),
      trip({ driverId: "d2", driver: "Lemma", departsAt: "2026-12-14T04:00:00Z", arrivedAt: "2026-12-14T08:00:00Z" }),
      trip({ day: "2026-12-13", departsAt: "2026-12-13T05:00:00Z", status: "cancelled" }),
      trip({ driverId: null }),
    ]);
    expect(rows).toEqual([
      { driverId: "d1", driver: "Gemechu", day: "2026-12-14", trips: 2, start: "2026-12-14T02:50:00Z", end: "2026-12-14T17:20:00Z", hours: 14.5, long: true },
      { driverId: "d2", driver: "Lemma", day: "2026-12-14", trips: 1, start: "2026-12-14T04:00:00Z", end: "2026-12-14T08:00:00Z", hours: 4, long: false },
    ]);
  });

  it("leaves hours open while the last trip has not arrived", () => {
    const [row] = driverDays([trip({ arrivedAt: null, status: "departed" })]);
    expect(row.hours).toBeNull();
    expect(row.long).toBe(false);
  });
});
