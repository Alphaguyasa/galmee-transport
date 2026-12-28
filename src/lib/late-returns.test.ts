import { describe, expect, it } from "vitest";
import { sellerDay } from "./day-sales";
import { asSale, givenBackOn, givenCash, lateReturnHref, lateSalesOf, type LateReturn } from "./late-returns";

const back = (id: string, more: Partial<LateReturn> = {}): LateReturn => ({
  id, kind: "ticket", no: 4, who: null, phone: null, route: "A → B", departureId: "d", departsAt: null, amount: 300, method: "cash", onboard: false,
  soldDay: "2026-12-27", soldAt: "2026-12-27T07:00:00Z", soldBy: "seller", givenDay: "2026-12-28", givenAt: "2026-12-28T07:00:00Z", givenBy: "manager", giver: "Manager", reason: "Ill", ...more,
});

describe("money given back on a later day", () => {
  const rows = [
    back("a"), back("b", { method: "telebirr" }), back("c", { onboard: true, amount: 140.1, givenAt: "2026-12-28T09:00:00Z" }),
    back("d", { kind: "parcel", departureId: null, amount: 80.2, givenBy: "owner" }), back("e", { soldBy: "other" }),
  ];
  it("leaves the day of the sale as it was settled", () => {
    const sales = lateSalesOf(rows, "2026-12-27", "seller");
    expect(sales.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
    expect(sellerDay(sales.map(asSale), 0)).toMatchObject({ toHandIn: 380.2, onboard: 140.1, tickets: 2, parcels: 1 });
    expect(givenBackOn(rows, "2026-12-27")).toEqual([]);
  });
  it("takes it from the person who gave it, on the day it was given, also for a ticket sold on the bus", () => {
    expect(lateSalesOf(rows, "2026-12-28")).toEqual([]);
    expect(givenBackOn(rows, "2026-12-28").map((r) => r.id)).toEqual(["c", "a", "b", "d", "e"]);
    const mine = givenBackOn(rows, "2026-12-28", "manager");
    expect(givenCash(mine)).toBe(740.1);
    expect(sellerDay([], 50, givenCash(mine)).toHandIn).toBe(-790.1);
  });
  it("leads to the sale", () => {
    expect(lateReturnHref(rows[0]!)).toBe("/departures/d");
    expect(lateReturnHref(rows[3]!)).toBe("/parcels/d");
  });
});
