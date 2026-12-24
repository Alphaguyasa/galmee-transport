import { describe, expect, it } from "vitest";
import { boardGroups, boardRoutes } from "./board-groups";

const trip = (id: string, status: string) => ({ id, status });

describe("boardGroups", () => {
  it("puts what can still be sold first, then the road, then what is over", () => {
    const g = boardGroups([trip("a", "arrived"), trip("b", "departed"), trip("c", "boarding"), trip("d", "cancelled"), trip("e", "scheduled")]);
    expect([g.open, g.road, g.done].map((l) => l.map((t) => t.id))).toEqual([["c", "e"], ["b"], ["a", "d"]]);
  });
  it("keeps one list when nothing is left to sell", () => {
    const g = boardGroups([trip("a", "arrived"), trip("b", "departed")]);
    expect(g.open.map((t) => t.id)).toEqual(["a", "b"]);
    expect(g.road.length + g.done.length).toBe(0);
  });
});

describe("boardRoutes", () => {
  it("names each route once", () => {
    const t = (routeId: string, destination: string) => ({ routeId, origin: "Shashamane", destination });
    expect(boardRoutes([t("2", "Hawassa"), t("1", "Dodola"), t("2", "Hawassa")])).toEqual([
      { id: "1", label: "Shashamane → Dodola" },
      { id: "2", label: "Shashamane → Hawassa" },
    ]);
  });
});
