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

  it("an empty trip hands over nothing", () => {
    const s = tripSettlement([], []);
    expect(s.cashToHandOver).toBe(0);
    expect(s.onboard.byMethod).toEqual([]);
    expect(s.total).toBe(0);
  });
});
