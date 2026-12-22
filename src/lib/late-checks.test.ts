import { describe, expect, it } from "vitest";
import { lateCheck, parseLateChecks, withLateCheck, type LateCheck } from "./late-checks";

const at = Date.parse("2026-12-22T04:00:00Z");
const entry = { rpc: "tr_check_ticket", client_ref: "r1", args: { p_departure: "d1", p_code: "A7K2MP" }, created_at: at };
const already = { result: "already", seat: 7, at: "2026-12-22T03:50:00Z", by: "Abel" };

describe("checks the server refused later", () => {
  it("keeps a ticket used at another door, with both times", () => {
    expect(lateCheck(entry, already)).toEqual({
      ref: "r1", departure: "d1", code: "A7K2MP", letOnAt: "2026-12-22T04:00:00.000Z",
      outcome: { result: "already", seat: 7, at: "2026-12-22T03:50:00Z", by: "Abel" },
    });
  });

  it("keeps a voided ticket, and nothing when the server agreed or the entry is something else", () => {
    expect(lateCheck(entry, { result: "not_found" })?.outcome).toEqual({ result: "not_found" });
    expect(lateCheck(entry, { result: "ok", seat: 7 })).toBeNull();
    expect(lateCheck({ ...entry, rpc: "tr_sell_ticket" }, already)).toBeNull();
  });

  it("lists each check once, newest first, 30 at most", () => {
    const item = lateCheck(entry, already) as LateCheck;
    expect(withLateCheck([item], item)).toHaveLength(1);
    const many = Array.from({ length: 30 }, (_, i) => ({ ...item, ref: `x${i}` }));
    const next = withLateCheck(many, item);
    expect(next).toHaveLength(30);
    expect(next[0].ref).toBe("r1");
  });

  it("reads the stored list back, without old or broken lines", () => {
    const item = lateCheck(entry, already) as LateCheck;
    const raw = JSON.stringify([item, { ref: "x" }, null, { ...item, ref: "old", letOnAt: "2026-12-01T00:00:00Z" }]);
    expect(parseLateChecks(raw, at + 1000)).toEqual([item]);
    expect(parseLateChecks("{", at)).toEqual([]);
    expect(parseLateChecks(null, at)).toEqual([]);
  });
});
