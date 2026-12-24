import { describe, expect, it } from "vitest";
import { costsByBus, costsByKind, costsByRoute, costTotals, perTrip } from "./trip-costs";

const costs = [
  { kind: "toll", amount: 60.1, paidFrom: "onboard", struckOut: false, vehicleId: "a" },
  { kind: "toll", amount: 60.2, paidFrom: "onboard", struckOut: false, vehicleId: "a" },
  { kind: "allowance", amount: 300, paidFrom: "office", struckOut: false, vehicleId: "a" },
  { kind: "repair", amount: 999, paidFrom: "onboard", struckOut: true, vehicleId: "b" },
  { kind: "fuel", amount: 500, paidFrom: "onboard", struckOut: false, vehicleId: "b" },
] as const;

describe("trip costs", () => {
  it("adds up by who paid and leaves out what was struck out", () => {
    expect(costTotals(costs)).toEqual({ onboard: 620.3, office: 300, total: 920.3 });
    expect(costTotals([])).toEqual({ onboard: 0, office: 0, total: 0 });
  });
  it("groups by kind, the largest first", () => {
    expect(costsByKind(costs)).toEqual([
      { kind: "fuel", count: 1, total: 500 },
      { kind: "allowance", count: 1, total: 300 },
      { kind: "toll", count: 2, total: 120.3 },
    ]);
  });
  it("leaves fuel to the fuel book when costs are added up per bus", () => {
    expect([...costsByBus(costs)]).toEqual([["a", 420.3]]);
  });

  it("adds up per route, leaving out fuel, struck out costs and those of no departure", () => {
    const routes = ["r1", "r2", null, "r1", "r1"];
    expect([...costsByRoute(costs.map((c, i) => ({ ...c, routeId: routes[i] })))]).toEqual([["r1", 60.1], ["r2", 60.2]]);
  });

  it("says what a trip leaves on average", () => {
    expect(perTrip({ departures: 3, ticketTotal: 1000, parcelTotal: 100 }, 100)).toBe(333.33);
    expect(perTrip({ departures: 2, ticketTotal: 100, parcelTotal: 0 }, 300)).toBe(-100);
    expect(perTrip({ departures: 0, ticketTotal: 0, parcelTotal: 50 }, 0)).toBeNull();
  });
});
