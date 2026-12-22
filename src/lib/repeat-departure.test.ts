import { describe, expect, it } from "vitest";
import { repeatDays, repeatResult } from "./repeat-departure";

describe("repeatDays", () => {
  it("runs over the end of a month and stays within the limit", () => {
    expect(repeatDays("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(repeatDays("2026-12-30", 0)).toEqual(["2026-12-30"]);
    expect(repeatDays("2026-12-30", 99)).toHaveLength(15);
  });
});

describe("repeatResult", () => {
  it("counts days the bus already leaves then apart from real errors", () => {
    expect(repeatResult([{ ok: true }, { ok: false, error: "vehicle_busy" }, { ok: true }])).toEqual({ added: 2, busy: 1, error: null });
    expect(repeatResult([{ ok: true }, { ok: false, error: "vehicle_busy" }, { ok: false, error: "generic" }])).toEqual({ added: 1, busy: 1, error: "generic" });
  });
});
