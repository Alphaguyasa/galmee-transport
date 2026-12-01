/**
 * Server error reports in Sentry's envelope format, sent with plain fetch (no SDK).
 * Only what is needed to find the bug leaves the server: the error type, message, stack,
 * digest, route pattern and request path. Never cookies, headers, query strings or bodies,
 * since those can hold sessions, phone numbers or customer names.
 */

export type Dsn = { endpoint: string; publicKey: string; dsn: string };

/** Parses https://<key>@<host>/<project>; returns null for anything else (reporting then stays off). */
export function parseDsn(raw: string | undefined): Dsn | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const project = url.pathname.replace(/^\/+|\/+$/g, "");
  if (url.protocol !== "https:" || !url.username || !/^\d+$/.test(project)) return null;
  return {
    endpoint: `https://${url.host}/api/${project}/envelope/`,
    publicKey: decodeURIComponent(url.username),
    dsn: `https://${url.username}@${url.host}/${project}`,
  };
}

export type ErrorContext = {
  routePath: string;
  routeType: string;
  path: string;
  method: string;
};

const MAX_MESSAGE = 500;
const MAX_FRAMES = 30;

function clip(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** Stack lines as Sentry frames, oldest call first. */
function frames(stack: string | undefined) {
  if (!stack) return undefined;
  const out = stack
    .split("\n")
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at "))
    .slice(0, MAX_FRAMES)
    .map((line) => {
      const m = /^at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line);
      return m
        ? { function: m[1] ?? "?", filename: m[2], lineno: Number(m[3]), colno: Number(m[4]) }
        : { function: clip(line.slice(3), 200) };
    })
    .reverse();
  return out.length ? { frames: out } : undefined;
}

export function buildErrorEnvelope(
  err: unknown,
  ctx: ErrorContext,
  opts: { dsn: Dsn; eventId: string; now: Date; release?: string; environment?: string },
): string {
  const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : "Non-error thrown");
  const digest =
    typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : undefined;
  const path = ctx.path.split("?")[0].split("#")[0];
  const event = {
    event_id: opts.eventId,
    timestamp: opts.now.getTime() / 1000,
    platform: "node",
    level: "error",
    logger: "galmee-transport",
    release: opts.release,
    environment: opts.environment,
    transaction: ctx.routePath,
    tags: { route_type: ctx.routeType, ...(digest ? { digest } : {}) },
    request: { method: ctx.method, url: path },
    exception: {
      values: [{ type: clip(e.name || "Error", 100), value: clip(e.message || "", MAX_MESSAGE), stacktrace: frames(e.stack) }],
    },
  };
  const header = { event_id: opts.eventId, dsn: opts.dsn.dsn, sent_at: opts.now.toISOString() };
  const body = JSON.stringify(event);
  return `${JSON.stringify(header)}\n${JSON.stringify({ type: "event", length: new TextEncoder().encode(body).length })}\n${body}\n`;
}

export function authHeader(dsn: Dsn): string {
  return `Sentry sentry_version=7, sentry_key=${dsn.publicKey}, sentry_client=galmee-transport/1.0`;
}
