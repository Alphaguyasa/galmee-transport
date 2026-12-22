import { describe, expect, it } from "vitest";
import { tripClashes, usualMinutes, type PlannedTrip } from "./trip-clashes";

const ran = (minutes: number, routeId = "r") => ({ routeId, departedAt: "2026-12-20T03:00:00Z", arrivedAt: new Date(Date.parse("2026-12-20T03:00:00Z") + minutes * 60_000).toISOString() });
const trip = (id: string, time: string, over: Partial<PlannedTrip> = {}): PlannedTrip => ({
  id, routeId: "r", destination: "Hawassa", vehicleId: "v1", vehicle: "Bus 1", driverId: "d1", driver: "Kedir", departsAt: `2026-12-22T${time}:00Z`, status: "scheduled", ...over,
});
const usual = new Map([["r", 60]]);

describe("usualMinutes", () => {
  it("takes the median and leaves out buttons pressed by mistake", () => {
    expect(usualMinutes([ran(50), ran(60), ran(300), ran(1), ran(5000), { routeId: "r", departedAt: null, arrivedAt: null }]).get("r")).toBe(60);
  });
  it("does not judge a route with fewer than three trips", () => {
    expect(usualMinutes([ran(50), ran(60)]).size).toBe(0);
  });
});

describe("tripClashes", () => {
  it("finds a bus that leaves again before it can be there, once for bus and driver together", () => {
    const list = tripClashes([trip("b", "04:30"), trip("a", "04:00")], usual);
    expect(list).toEqual([{ what: "bus", name: "Bus 1", minutes: 60, first: { id: "a", departsAt: "2026-12-22T04:00:00Z", destination: "Hawassa" }, next: { id: "b", departsAt: "2026-12-22T04:30:00Z", destination: "Hawassa" } }]);
  });
  it("finds a driver on two buses", () => {
    expect(tripClashes([trip("a", "04:00"), trip("b", "04:30", { vehicleId: "v2", vehicle: "Bus 2" })], usual)).toMatchObject([{ what: "driver", name: "Kedir" }]);
  });
  it("is quiet with enough time, an unknown route, a cancelled or arrived trip, or no driver", () => {
    expect(tripClashes([trip("a", "04:00"), trip("b", "05:00")], usual)).toEqual([]);
    expect(tripClashes([trip("a", "04:00", { routeId: "x" }), trip("b", "04:30")], usual)).toEqual([]);
    expect(tripClashes([trip("a", "04:00", { status: "cancelled" }), trip("b", "04:30")], usual)).toEqual([]);
    expect(tripClashes([trip("a", "04:00", { status: "arrived" }), trip("b", "04:30")], usual)).toEqual([]);
    expect(tripClashes([trip("a", "04:00", { driverId: null }), trip("b", "04:30", { driverId: null, vehicleId: "v2" })], usual)).toEqual([]);
  });
});
