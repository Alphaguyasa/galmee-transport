import { describe, expect, it } from "vitest";
import { minutesLeft, parseConfirmResult, parsePendingRows, telegramConfirmStrings } from "./telegram-confirm";

const ID = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";

describe("parsePendingRows", () => {
  it("keeps well-formed rows and cleans the name", () => {
    const rows = parsePendingRows([
      { id: ID, kind: "owner", chat_name: "  Abebe (@abebe) ", requested_at: "2026-12-14T09:00:00Z", expires_at: "2026-12-14T09:10:00Z" },
      { id: ID, kind: "staff", chat_name: null, requested_at: "2026-12-14T09:00:00Z", expires_at: "2026-12-14T09:10:00Z" },
    ]);
    expect(rows).toEqual([
      { id: ID, kind: "owner", chatName: "Abebe (@abebe)", requestedAt: "2026-12-14T09:00:00Z", expiresAt: "2026-12-14T09:10:00Z" },
      { id: ID, kind: "staff", chatName: null, requestedAt: "2026-12-14T09:00:00Z", expiresAt: "2026-12-14T09:10:00Z" },
    ]);
  });

  it("drops customer rows, bad ids, bad dates and non-arrays", () => {
    const base = { id: ID, kind: "owner", chat_name: "x", requested_at: "2026-12-14T09:00:00Z", expires_at: "2026-12-14T09:10:00Z" };
    expect(parsePendingRows([{ ...base, kind: "customer" }, { ...base, id: "1" }, { ...base, expires_at: "soon" }, null])).toEqual([]);
    expect(parsePendingRows(null)).toEqual([]);
    expect(parsePendingRows({ rows: [] })).toEqual([]);
  });
});

describe("minutesLeft", () => {
  const now = new Date("2026-12-14T09:00:00Z");
  it("rounds up and stops at 0", () => {
    expect(minutesLeft("2026-12-14T09:10:00Z", now)).toBe(10);
    expect(minutesLeft("2026-12-14T09:00:01Z", now)).toBe(1);
    expect(minutesLeft("2026-12-14T09:00:00Z", now)).toBe(0);
    expect(minutesLeft("2026-12-14T08:59:00Z", now)).toBe(0);
    expect(minutesLeft("not a date", now)).toBe(0);
  });
});

describe("parseConfirmResult", () => {
  it("reads the database answer", () => {
    expect(parseConfirmResult({ ok: true, decision: "accepted" })).toEqual({ ok: true, decision: "accepted" });
    expect(parseConfirmResult({ ok: true, decision: "refused" })).toEqual({ ok: true, decision: "refused" });
    expect(parseConfirmResult({ ok: false, reason: "expired" })).toEqual({ ok: false, reason: "expired" });
    expect(parseConfirmResult({ ok: false, reason: "something new" })).toEqual({ ok: false, reason: "generic" });
    expect(parseConfirmResult({ ok: true })).toEqual({ ok: false, reason: "generic" });
    expect(parseConfirmResult(null)).toEqual({ ok: false, reason: "generic" });
  });
});

describe("telegramConfirmStrings", () => {
  it("has every line in am, om and en", () => {
    for (const lang of ["am", "om", "en"]) {
      const s = telegramConfirmStrings(lang);
      expect(s.wants("Abebe", "owner")).toContain("Abebe");
      expect(s.wants("Abebe", "staff")).not.toBe(s.wants("Abebe", "owner"));
      expect(s.minutes(3)).toContain("3");
      for (const v of [s.title, s.hint, s.noName, s.yes, s.no, s.accepted, s.refused, s.checkAgain, ...Object.values(s.reasons)]) {
        expect(v.length).toBeGreaterThan(3);
      }
    }
    expect(telegramConfirmStrings("fr")).toBe(telegramConfirmStrings("en"));
  });
});
