import { describe, expect, it } from "vitest";
import { departureTimes } from "./departure-times";

const dep = (routeId: string, time: string, seats: number, sold: number, status = "arrived") => ({
  routeId,
  origin: routeId === "r1" ? "Shashamane" : "Shashamane",
  destination: routeId === "r1" ? "Hawassa" : "Addis Ababa",
  time,
  seats,
  sold,
  status,
});

describe("departureTimes", () => {
  it("groups trips per route and clock time, earliest first, with average sold and fill", () => {
    const r = departureTimes([
      dep("r1", "08:30", 60, 57),
      dep("r1", "06:00", 60, 60),
      dep("r1", "08:30", 60, 51),
      dep("r1", "14:00", 60, 12),
      dep("r1", "14:00", 60, 60, "cancelled"),
      dep("r2", "05:30", 45, 45),
    ]);
    expect(r.map((x) => x.destination)).toEqual(["Addis Ababa", "Hawassa"]);
    expect(r[1].slots).toEqual([
      { time: "06:00", trips: 1, avgSold: 60, fill: 100, emptySeats: 0 },
      { time: "08:30", trips: 2, avgSold: 54, fill: 90, emptySeats: 12 },
      { time: "14:00", trips: 1, avgSold: 12, fill: 20, emptySeats: 48 },
    ]);
  });

  it("is empty without trips", () => {
    expect(departureTimes([])).toEqual([]);
  });
});
