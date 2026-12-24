import { describe, expect, it } from "vitest";
import {
  MOVE_STRINGS, cashMoveSheet, drawerCash, expensesByCategory, mayStrikeOut, moveProblem, moveTotals, movesByPerson, readMove, toMoves, type CashMove, type CashMoveRow,
} from "./cash-moves";

const move = (over: Partial<CashMove>): CashMove => ({
  id: "1", day: "2026-12-23", kind: "expense", category: "food", amount: 10, method: "cash", note: null, at: "2026-12-23T08:00:00Z", byId: "me", byName: "Me", struckOut: null, ...over,
});
const ref = "00000000-0000-4000-8000-000000000001";

describe("adding up moves", () => {
  const moves = [
    move({ amount: 0.1 }), move({ amount: 0.2, category: "rent" }), move({ kind: "owner", category: null, amount: 1000 }), move({ kind: "bank", category: null, amount: 2000 }),
    move({ kind: "float", category: null, amount: 500 }), move({ amount: 700, category: "rent", method: "telebirr" }), move({ amount: 99, struckOut: "twice" }),
  ];
  it("lets only cash touch the drawer and leaves struck out moves alone", () => {
    expect(moveTotals(moves)).toEqual({ cashOut: 3000.3, cashIn: 500, expenses: 700.3, owner: 1000, bank: 2000, count: 6 });
  });
  it("says what should be in the drawer, also below zero", () => {
    expect(drawerCash(5000.1, moveTotals(moves))).toBe(2499.8);
    expect(drawerCash(0, { cashIn: 0, cashOut: 20 })).toBe(-20);
  });
  it("keeps the cash that went through each person's hands apart", () => {
    const own = movesByPerson([move({ amount: 50 }), move({ amount: 20, struckOut: "x" }), move({ amount: 5, method: "telebirr", byId: "b" }), move({ kind: "float", category: null, amount: 300, byId: "c" }), move({ byId: null })]);
    expect([...own].map(([id, t]) => [id, t.cashIn, t.cashOut])).toEqual([["me", 0, 50], ["c", 300, 0]]);
  });
  it("writes a sheet with money out below zero", () => {
    const { name, rows } = cashMoveSheet([move({ amount: 12.5, note: "tea" }), move({ kind: "float", category: null, amount: 300, struckOut: "twice" })], "en");
    expect(name).toBe("Money out of the drawer");
    expect(rows.slice(1)).toEqual([["2026-12-23", "Paid for something", "Food and tea", -12.5, "Cash", "tea", "Me", null], ["2026-12-23", "Put into the drawer", null, 300, "Cash", null, "Me", "twice"]]);
    for (const lang of ["am", "om"]) expect(cashMoveSheet([], lang).name.length).toBeLessThanOrEqual(31);
  });
  it("puts the biggest kind of expense first", () => {
    expect(expensesByCategory(moves)).toEqual([{ category: "rent", amount: 700.2, count: 2 }, { category: "food", amount: 0.1, count: 1 }]);
  });
});

describe("rows from the database", () => {
  const row: CashMoveRow = { id: "1", business_date: "2026-12-23", kind: "expense", category: "food", amount: "12.50", method: "cash", note: null, created_at: "x", created_by: "u", created_by_name: "U", voided_at: null, void_reason: null };
  it("reads amounts as numbers and struck out moves with their reason", () => {
    expect(toMoves([row, { ...row, voided_at: "y", void_reason: "twice" }]).map((m) => [m.amount, m.struckOut])).toEqual([[12.5, null], [12.5, "twice"]]);
  });
  it("leaves an unknown kind out, and shows an unknown expense as something else", () => {
    expect(toMoves([{ ...row, kind: "loan" }])).toEqual([]);
    expect(toMoves([{ ...row, category: "marketing" }])[0].category).toBe("other");
  });
});

describe("who may strike out", () => {
  const me = { userId: "me", manager: false, today: "2026-12-23" };
  it("staff: their own, today", () => {
    expect(mayStrikeOut(move({}), me)).toBe(true);
    expect(mayStrikeOut(move({ byId: "other" }), me)).toBe(false);
    expect(mayStrikeOut(move({ day: "2026-12-22" }), me)).toBe(false);
  });
  it("owner and manager: any, once", () => {
    expect(mayStrikeOut(move({ byId: "other", day: "2026-12-20" }), { ...me, manager: true })).toBe(true);
    expect(mayStrikeOut(move({ struckOut: "x" }), { ...me, manager: true })).toBe(false);
  });
});

describe("reading the form", () => {
  const good = { kind: "expense", category: "food", amount: "1,250.50", method: "cash", note: "  tea  for all ", day: "2026-12-23", clientRef: ref };
  it("takes commas and tidies the note", () => {
    expect(readMove(good)).toEqual({ ok: true, move: { kind: "expense", category: "food", amount: 1250.5, method: "cash", note: "tea for all", day: "2026-12-23", clientRef: ref } });
  });
  it("drops the kind of expense when it is not one", () => {
    expect(readMove({ ...good, kind: "owner" })).toMatchObject({ ok: true, move: { category: null } });
  });
  it.each([
    [{ amount: "" }, "amount"], [{ amount: "0" }, "amount"], [{ amount: "-5" }, "amount"], [{ amount: "1.234" }, "amount"], [{ amount: "1e3" }, "amount"],
    [{ category: "other", note: "" }, "note"], [{ note: "x" }, "note"], [{ day: "today" }, "day"], [{ kind: "gift" }, "generic"], [{ category: "" }, "generic"], [{ clientRef: "1" }, "generic"],
  ])("refuses %j", (over, problem) => expect(readMove({ ...good, ...over })).toEqual({ ok: false, problem }));
});

describe("words", () => {
  it("turns database errors into something to act on", () => {
    expect(["locked", "not_allowed", "too_late", "bad_amount", "note_required", "reason_required", "day_out_of_range", "already_voided", "boom", undefined].map(moveProblem)).toEqual([
      "locked", "not_allowed", "not_allowed", "amount", "note", "reason", "day", "gone", "generic", "generic",
    ]);
  });
  it("has the same strings in every language", () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v).map((x) => `${k}.${x}`) : [k])).sort();
    for (const lang of ["am", "om"] as const) expect(keys(MOVE_STRINGS[lang])).toEqual(keys(MOVE_STRINGS.en));
  });
});
