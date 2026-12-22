import { describe, expect, it } from "vitest";
import { checkOnPhone, checkProgress, checkWindowOpen, cleanCode, queuedChecks, readOutcome, spacedCode, type ManifestSeat } from "./ticket-check";

const seat = (n: number, code: string | null, checkedAt: string | null = null): ManifestSeat => ({ ticketId: String(n), seat: n, code, name: "Sara", phoneTail: "567", checkedAt });
const list = [seat(1, "A7K2MP"), seat(2, "C3D4E5", "2026-12-22T06:00:00Z"), seat(3, null)];

describe("codes", () => {
  it("cleans what people type and refuses what cannot be a code", () => {
    expect(cleanCode(" a7k 2mp ")).toBe("A7K2MP");
    expect(cleanCode("A7K-2MP")).toBe("A7K2MP");
    for (const bad of ["", "A7K2M", "A7K2MPX", "A7K2M0", "https://pay.example/x"]) expect(cleanCode(bad)).toBeNull();
    expect(spacedCode("A7K2MP")).toBe("A7K 2MP");
  });
});

describe("readOutcome", () => {
  it("reads each answer of the server", () => {
    expect(readOutcome({ result: "ok", seat: 4, name: "Sara", phone_tail: "567", fare: 80 })).toEqual({ result: "ok", seat: 4, name: "Sara", phoneTail: "567" });
    expect(readOutcome({ result: "already", seat: 4, at: "2026-12-22T06:00:00Z", by: "Musa" })).toEqual({ result: "already", seat: 4, at: "2026-12-22T06:00:00Z", by: "Musa" });
    expect(readOutcome({ result: "wrong_departure", departure: "Shashamane - Hawassa", seat: 2 })).toEqual({ result: "wrong_departure", departure: "Shashamane - Hawassa" });
    expect(readOutcome({ result: "not_found" })).toEqual({ result: "not_found" });
  });
  it("never turns a strange answer into a pass", () => {
    for (const odd of [null, undefined, [], "ok", { result: "OK" }]) expect(readOutcome(odd).result).toBe("not_found");
  });
});

describe("checkOnPhone", () => {
  it("passes a code once", () => {
    expect(checkOnPhone(list, new Map(), "A7K2MP")).toEqual({ result: "ok", seat: 1, name: "Sara", phoneTail: "567" });
    expect(checkOnPhone(list, new Map([["A7K2MP", "2026-12-22T07:00:00Z"]]), "A7K2MP")).toMatchObject({ result: "already", seat: 1, at: "2026-12-22T07:00:00Z" });
    expect(checkOnPhone(list, new Map(), "C3D4E5")).toMatchObject({ result: "already", seat: 2 });
  });
  it("says a code is not in the list, not that it is false", () => {
    expect(checkOnPhone(list, new Map(), "X9X9X9").result).toBe("not_in_list");
  });
});

describe("progress and window", () => {
  it("counts seats checked on the server and on this phone", () => {
    const p = checkProgress(list, new Set(["A7K2MP"]));
    expect(p).toMatchObject({ sold: 3, checked: 2 });
    expect(p.open.map((s) => s.seat)).toEqual([3]);
  });
  it("finds only this departure's waiting checks", () => {
    const e = (rpc: string, dep: string, code: string, state = "pending") => ({ rpc, state, args: { p_departure: dep, p_code: code } });
    expect([...queuedChecks([e("tr_check_ticket", "d", "A7K2MP"), e("tr_check_ticket", "x", "C3D4E5"), e("tr_check_ticket", "d", "H7H7H7", "dead"), e("tr_sell_ticket", "d", "K9K9K9")], "d")]).toEqual(["A7K2MP"]);
  });
  it("is open from a day before to a day after", () => {
    const at = "2026-12-22T06:00:00Z";
    expect(checkWindowOpen(at, Date.parse("2026-12-21T06:00:00Z"))).toBe(true);
    expect(checkWindowOpen(at, Date.parse("2026-12-23T06:00:01Z"))).toBe(false);
  });
});
