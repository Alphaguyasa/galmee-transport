import { describe, expect, it } from "vitest";
import { authHeader, buildErrorEnvelope, parseDsn } from "./error-report";

const DSN = "https://abc123@o42.ingest.sentry.io/4507";

describe("parseDsn", () => {
  it("reads key, host and project", () => {
    const d = parseDsn(DSN)!;
    expect(d.endpoint).toBe("https://o42.ingest.sentry.io/api/4507/envelope/");
    expect(d.publicKey).toBe("abc123");
    expect(authHeader(d)).toContain("sentry_key=abc123");
  });

  it("stays off for missing or odd values", () => {
    for (const bad of [undefined, "", "not a url", "http://k@h.io/1", "https://h.io/1", "https://k@h.io/abc"]) {
      expect(parseDsn(bad)).toBeNull();
    }
  });
});

describe("buildErrorEnvelope", () => {
  const dsn = parseDsn(DSN)!;
  const now = new Date("2026-11-29T18:00:00Z");
  const ctx = { routePath: "/sales/[id]", routeType: "render", path: "/sales/9f?w=80&phone=0911223344", method: "GET" };

  it("is three lines: header, item header with the right length, event", () => {
    const err = Object.assign(new Error("sale_receipt_failed"), { digest: "123456" });
    const [h, item, body] = buildErrorEnvelope(err, ctx, { dsn, eventId: "a".repeat(32), now }).trimEnd().split("\n");
    expect(JSON.parse(h)).toEqual({ event_id: "a".repeat(32), dsn: DSN, sent_at: now.toISOString() });
    expect(JSON.parse(item)).toEqual({ type: "event", length: new TextEncoder().encode(body).length });
    const ev = JSON.parse(body);
    expect(ev.transaction).toBe("/sales/[id]");
    expect(ev.tags).toEqual({ route_type: "render", digest: "123456" });
    expect(ev.exception.values[0]).toMatchObject({ type: "Error", value: "sale_receipt_failed" });
    expect(ev.exception.values[0].stacktrace.frames.length).toBeGreaterThan(0);
  });

  it("never sends the query string or headers", () => {
    const text = buildErrorEnvelope(new Error("x"), ctx, { dsn, eventId: "b".repeat(32), now });
    expect(text).not.toContain("0911223344");
    expect(text).not.toContain("cookie");
    expect(JSON.parse(text.trimEnd().split("\n")[2]).request).toEqual({ method: "GET", url: "/sales/9f" });
  });

  it("handles thrown strings and long messages", () => {
    const ev = JSON.parse(buildErrorEnvelope("boom", ctx, { dsn, eventId: "c".repeat(32), now }).trimEnd().split("\n")[2]);
    expect(ev.exception.values[0].value).toBe("boom");
    const long = JSON.parse(
      buildErrorEnvelope(new Error("y".repeat(2000)), ctx, { dsn, eventId: "d".repeat(32), now }).trimEnd().split("\n")[2],
    );
    expect(long.exception.values[0].value.length).toBe(500);
  });
});
