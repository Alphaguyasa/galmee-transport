import { describe, expect, it } from "vitest";
import { withQuietBuses } from "./bus-rows";

describe("withQuietBuses", () => {
  it("adds buses that only had a hire, fuel or costs, once, after the others", () => {
    const row = { vehicleId: "a", plate: "A", name: null, departures: 2, seats: 90, tickets: 50, ticketTotal: 5000, onboardCash: 0 };
    const bus = (id: string) => ({ id, plate: id.toUpperCase(), name: null });
    const rows = withQuietBuses([row], ["a", "b", "c", "d"].map(bus), new Map([["a", 1], ["b", 1]]), new Set(["b", "c"]));
    expect(rows.map((r) => [r.vehicleId, r.departures])).toEqual([["a", 2], ["b", 0], ["c", 0]]);
    expect(rows[0]).toBe(row);
  });
});
