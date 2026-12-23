import { describe, expect, it } from "vitest";
import { moveTargets } from "./move-targets";

const dep = (id: string, over: object = {}) => ({ id, routeId: "r", fare: 80, status: "scheduled", seats: 45, sold: 10, departsAt: "2026-12-23T08:00:00Z", ...over });
const from = { departureId: "own", routeId: "r", fare: 80 };

describe("where a passenger can be moved", () => {
  it("offers the own bus first, then the soonest", () => {
    const list = [dep("late", { departsAt: "2026-12-24T08:00:00Z" }), dep("soon", { departsAt: "2026-12-23T06:00:00Z" }), dep("own")];
    expect(moveTargets(list, from).map((d) => d.id)).toEqual(["own", "soon", "late"]);
  });
  it("leaves out other routes, other fares, full buses and those that left", () => {
    const list = [dep("route", { routeId: "x" }), dep("fare", { fare: 100 }), dep("full", { sold: 45 }), dep("left", { status: "departed" }), dep("own", { status: "departed" }), dep("ok", { status: "boarding" })];
    expect(moveTargets(list, from).map((d) => d.id)).toEqual(["ok"]);
  });
  it("keeps the own bus when its fare was changed later", () => expect(moveTargets([dep("own", { fare: 100 })], from)).toHaveLength(1));
});
