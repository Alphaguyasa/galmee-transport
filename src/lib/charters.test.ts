import { describe, expect, it } from "vitest";
import { charterIncome, hiredTrips, instant, sortCharters, type CharterStatus } from "./charters";

const now = Date.parse("2026-12-23T06:00:00Z");
const hire = (id: string, status: CharterStatus, startsAt: string, endsAt: string, balance = 0) => ({ id, status, startsAt, endsAt, balance });

describe("charter lists", () => {
  const all = [
    hire("next", "confirmed", "2026-12-25T06:00:00Z", "2026-12-25T18:00:00Z", 500),
    hire("soon", "quote", "2026-12-24T06:00:00Z", "2026-12-24T18:00:00Z"),
    hire("old quote", "quote", "2026-12-01T06:00:00Z", "2026-12-01T18:00:00Z"),
    hire("not closed", "confirmed", "2026-12-20T06:00:00Z", "2026-12-20T18:00:00Z"),
    hire("owes", "done", "2026-12-10T06:00:00Z", "2026-12-10T18:00:00Z", 3000),
    hire("paid", "done", "2026-12-11T06:00:00Z", "2026-12-11T18:00:00Z"),
    hire("off", "cancelled", "2026-12-30T06:00:00Z", "2026-12-30T18:00:00Z"),
  ];
  it("puts the next trip first, keeps unpaid ones apart and lets old quotes go", () => {
    const { ahead, unpaid, past } = sortCharters(all, now);
    expect(ahead.map((c) => c.id)).toEqual(["not closed", "soon", "next"]);
    expect(unpaid.map((c) => c.id)).toEqual(["owes"]);
    expect(past.map((c) => c.id)).toEqual(["off", "paid", "old quote"]);
  });
});

describe("a trip planned with a hired bus", () => {
  const hired = [{ vehicleId: "a", startsAt: "2026-12-24T06:00:00.000Z", endsAt: "2026-12-24T18:00:00.000Z" }];
  const trip = (id: string, vehicleId: string, departsAt: string, status = "scheduled") => ({ id, vehicleId, departsAt, status });
  it("is found while the bus is away, not before, not when it is back, not for another bus", () => {
    const list = [
      trip("before", "a", "2026-12-24T05:59:00.000Z"), trip("away", "a", "2026-12-24T06:00:00.000Z"), trip("back", "a", "2026-12-24T18:00:00.000Z"),
      trip("other", "b", "2026-12-24T07:00:00.000Z"), trip("cancelled", "a", "2026-12-24T07:00:00.000Z", "cancelled"),
    ];
    expect(hiredTrips(list, hired).map((d) => d.id)).toEqual(["away"]);
  });
  it("compares instants written in different ways", () => expect(instant("2026-12-24T09:00:00+03:00")).toBe("2026-12-24T06:00:00.000Z"));
});

describe("charterIncome", () => {
  it("adds up per bus and together", () => {
    const { count, total, byBus } = charterIncome([{ vehicleId: "a", price: 18000.1 }, { vehicleId: "a", price: 2000.2 }, { vehicleId: "b", price: 500 }]);
    expect([count, total, [...byBus]]).toEqual([3, 20500.3, [["a", 20000.3], ["b", 500]]]);
    expect(charterIncome([])).toMatchObject({ count: 0, total: 0 });
  });
});
