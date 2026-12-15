import { describe, expect, it } from "vitest";
import { yesterdayBrief } from "./yesterday-buses";

describe("yesterdayBrief", () => {
  it("lists buses that ran, short ones first, with fill and totals", () => {
    const b = yesterdayBrief(
      [
        { vehicleId: "a", plate: "3-11111", name: "Bus 1", departures: 2, seats: 60, tickets: 54, ticketTotal: 13500 },
        { vehicleId: "b", plate: "3-22222", name: null, departures: 1, seats: 30, tickets: 12, ticketTotal: 3000 },
        { vehicleId: "c", plate: "3-33333", name: "Idle", departures: 0, seats: 0, tickets: 0, ticketTotal: 0 },
      ],
      [
        { vehicleId: "b", short: 250 },
        { vehicleId: null, short: 100 }, // a seller's shortage, not a bus's
        { vehicleId: "a", short: 0 },
      ],
    );
    expect(b.buses).toEqual([
      { vehicleId: "b", label: "3-22222", departures: 1, tickets: 12, takings: 3000, fill: 40, short: 250 },
      { vehicleId: "a", label: "Bus 1 (3-11111)", departures: 2, tickets: 54, takings: 13500, fill: 90, short: 0 },
    ]);
    expect(b).toMatchObject({ takings: 16500, tickets: 66, short: 250, shortBuses: 1 });
  });

  it("is empty on a day without trips", () => {
    expect(yesterdayBrief([], []).buses).toEqual([]);
  });
});
