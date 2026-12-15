import { describe, expect, it } from "vitest";
import { cashDaySummary } from "./cash-day-summary";

describe("cashDaySummary", () => {
  it("adds sellers and buses once and lists shortages biggest first", () => {
    const s = cashDaySummary([
      { kind: "seller", label: "Almaz", tickets: 40, parcels: 5, sold: 10600, handed: 10600, short: 0 },
      { kind: "seller", label: "Bekele", tickets: 20, parcels: 0, sold: 5000, handed: 4800, short: 200 },
      { kind: "vehicle", label: "Bus 7", tickets: 6, parcels: 0, sold: 1500, handed: 1000, short: 500 },
    ]);
    expect(s).toEqual({
      sold: 17100,
      handed: 16400,
      short: 700,
      tickets: 66,
      parcels: 5,
      shortRows: [
        { label: "Bus 7", short: 500 },
        { label: "Bekele", short: 200 },
      ],
    });
  });
});
