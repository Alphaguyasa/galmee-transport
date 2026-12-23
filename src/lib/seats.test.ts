import { describe, expect, it } from "vitest";
import { parseSeats, splitOutcomes } from "./seats";

describe("parseSeats", () => {
  it("reads a list once each, in order, and drops everything else", () => {
    expect(parseSeats("12,3,3, 7")).toEqual([3, 7, 12]);
    expect(parseSeats("0,81,x,-4,1e1,5")).toEqual([5]);
    expect(parseSeats(undefined)).toEqual([]);
    expect(parseSeats("9")).toEqual([9]);
  });
});

it("keeps apart what was sold, what waits and what was refused", () => {
  expect(splitOutcomes([{ seat: 1, result: "sold" }, { seat: 2, result: "refused", error: "seat_taken" }, { seat: 3, result: "saved" }])).toEqual({
    sold: [1], saved: [3], refused: [{ seat: 2, error: "seat_taken" }],
  });
});
