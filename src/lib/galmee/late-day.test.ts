import { describe, expect, it } from "vitest";
import { lateClock, lateDay, lateDayStrings, lateMoment, type LateRow } from "./late-day";

const row = (over: Partial<LateRow>): LateRow => ({ ref_table: "payments", client_ref: "a", amount: "10.00", taken_at: "2026-12-26T17:00:00Z", arrived_at: "2026-12-27T05:10:00Z", on_taken_day: true, reason: null, user_id: "u", ...over });

describe("lateDay", () => {
  it("counts one sale once, with what it was worth and not only what was paid", () => {
    const { cameLater, fromEarlier } = lateDay([row({ ref_table: "credit_ledger", amount: 60 }), row({ amount: 40 }), row({ ref_table: "sales", amount: "100.00" })], "2026-12-26");
    expect(cameLater.map((e) => e.amount)).toEqual([100]);
    expect(fromEarlier).toEqual([]);
  });

  it("puts an entry of a closed day on the day it arrived, and nowhere else", () => {
    const closed = row({ on_taken_day: false, reason: "closed" });
    expect(lateDay([closed], "2026-12-26")).toEqual({ cameLater: [], fromEarlier: [] });
    expect(lateDay([closed], "2026-12-27").fromEarlier).toHaveLength(1);
    expect(lateDay([row({})], "2026-12-27")).toEqual({ cameLater: [], fromEarlier: [] });
  });

  it("goes by the day in Addis Ababa and sorts by the time it was taken", () => {
    const rows = [row({ client_ref: "b", taken_at: "2026-12-26T20:59:00Z" }), row({ client_ref: "c", taken_at: "2026-12-26T21:01:00Z" }), row({ client_ref: "a", taken_at: "2026-12-26T06:00:00Z" })];
    expect(lateDay(rows, "2026-12-26").cameLater.map((e) => e.key)).toEqual(["a", "b"]);
    expect(lateDay(rows, "2026-12-27").cameLater.map((e) => e.key)).toEqual(["c"]);
  });
});

describe("the words", () => {
  it("has every reason the database can give, in three languages", () => {
    for (const lang of ["en", "am", "om"]) {
      const s = lateDayStrings(lang);
      for (const reason of ["closed", "too_old", "future"]) expect(s.reason[reason]).toBeTruthy();
      expect(s.cameLater(3)).toContain("3");
    }
    expect(lateDayStrings("en").cameLater(1)).toBe("1 entry came later");
  });

  it("shows the clock of Addis Ababa and the Ethiopian day", () => {
    expect(lateClock("2026-12-26T17:05:00Z")).toBe("20:05");
    expect(lateMoment("2026-12-27T05:10:00Z", "en")).toMatch(/18.* 08:10$/);
  });
});
