import { describe, expect, it } from "vitest";
import { tripSettlement } from "./trip-settlement";

describe("tripSettlement", () => {
  it("splits office and on-board sales and asks the crew for the on-board cash only", () => {
    const s = tripSettlement(
      [
        { channel: "office", method: "cash", fare: 250 },
        { channel: "office", method: "telebirr", fare: 250 },
        { channel: "onboard", method: "cash", fare: 250 },
        { channel: "onboard", method: "telebirr", fare: 250 },
        { channel: "onboard", method: "cash", fare: 200.5 },
      ],
      [
        { fee: 100, method: "cash" },
        { fee: 60, method: "telebirr" },
      ],
    );
    expect(s.office).toEqual({ count: 2, total: 500 });
    expect(s.onboard.count).toBe(3);
    expect(s.onboard.total).toBe(700.5);
    expect(s.onboard.byMethod).toEqual([
      { method: "cash", count: 2, total: 450.5 },
      { method: "telebirr", count: 1, total: 250 },
    ]);
    expect(s.parcels).toEqual({ count: 2, total: 160 });
    expect(s.cashToHandOver).toBe(450.5);
    expect(s.total).toBe(1360.5);
  });

  it("takes what the crew paid on the road off the cash, and says when the crew is owed money", () => {
    const sold = [{ channel: "onboard" as const, method: "cash", fare: 500 }];
    const cost = (amount: number, paidFrom: "onboard" | "office", struckOut = false) => ({ kind: "toll" as const, amount, paidFrom, struckOut });
    const s = tripSettlement(sold, [], [cost(120, "onboard"), cost(300, "office"), cost(80, "onboard", true)]);
    expect(s.paidOnBoard).toEqual([{ kind: "toll", count: 1, total: 120 }]);
    expect([s.cashToHandOver, s.owedToCrew, s.total]).toEqual([380, 0, 500]);
    const more = tripSettlement(sold, [], [cost(620.5, "onboard")]);
    expect([more.cashToHandOver, more.owedToCrew]).toEqual([0, 120.5]);
  });

  it("an empty trip hands over nothing", () => {
    const s = tripSettlement([], []);
    expect(s.cashToHandOver).toBe(0);
    expect(s.onboard.byMethod).toEqual([]);
    expect(s.total).toBe(0);
  });
});
