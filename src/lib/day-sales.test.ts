import { describe, expect, it } from "vitest";
import { digitalPayments, foundSoFar, parseTicks, sellerDay, type SaleLine } from "./day-sales";

const line = (id: string, amount: number, method = "cash", more: Partial<SaleLine> = {}): SaleLine => ({
  id, kind: "ticket", at: "2026-12-24T06:00:00Z", sellerId: "s", amount, method, onboard: false, ...more,
});

describe("sellerDay", () => {
  it("counts the drawer like the office does", () => {
    const d = sellerDay(
      [
        line("a", 250), line("b", 80.1, "cash", { kind: "parcel" }), line("c", 250, "cash", { kind: "standby" }),
        line("d", 250, "telebirr"), line("e", 550, "bank"), line("f", 100, "telebirr", { kind: "parcel" }), line("g", 140, "cash", { onboard: true }),
      ],
      60.05,
    );
    expect(d).toMatchObject({ cash: 580.1, costs: 60.05, toHandIn: 520.05, onboard: 140, tickets: 3, parcels: 2, standby: 1 });
    expect(d.other).toEqual([{ method: "bank", total: 550 }, { method: "telebirr", total: 350 }]);
  });
  it("goes below zero when the seller paid more than was sold", () => {
    expect(sellerDay([line("a", 100)], 300).toHandIn).toBe(-200);
    expect(sellerDay([], 0)).toMatchObject({ toHandIn: 0, tickets: 0, other: [] });
  });
});

describe("digitalPayments", () => {
  it("groups by method in time order, those from the bus too, and leaves cash out", () => {
    const groups = digitalPayments([
      line("late", 10, "telebirr", { at: "2026-12-24T09:00:00Z" }), line("cash", 5), line("early", 20.5, "telebirr", { onboard: true, at: "2026-12-24T05:00:00Z" }), line("cbe", 7, "cbe_birr"),
    ]);
    expect(groups.map((g) => [g.method, g.total, g.lines.map((l) => l.id)])).toEqual([["telebirr", 30.5, ["early", "late"]], ["cbe_birr", 7, ["cbe"]]]);
  });
});

describe("ticks", () => {
  it("says how much is still to be found", () => {
    expect(foundSoFar([line("a", 10.1), line("b", 20.2), line("c", 5)], new Set(["c", "gone"]))).toEqual({ found: 1, missing: 30.3 });
  });
  it("reads only a list of ids", () => {
    expect(parseTicks('["a",1,"b"]')).toEqual(["a", "b"]);
    for (const bad of [null, "", "{", '{"a":1}']) expect(parseTicks(bad)).toEqual([]);
  });
});
