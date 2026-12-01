import type { Instrumentation } from "next";
import { authHeader, buildErrorEnvelope, parseDsn } from "@/lib/error-report";

/**
 * Server errors go to Sentry when SENTRY_DSN is set (server-only variable); without it nothing is sent.
 * Reporting never throws and gives up after 3 seconds, so it cannot slow down or break a page.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const dsn = parseDsn(process.env.SENTRY_DSN);
  if (!dsn) return;
  try {
    const body = buildErrorEnvelope(
      err,
      { routePath: context.routePath, routeType: context.routeType, path: request.path, method: request.method },
      {
        dsn,
        eventId: crypto.randomUUID().replace(/-/g, ""),
        now: new Date(),
        release: process.env.VERCEL_GIT_COMMIT_SHA,
        environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
      },
    );
    await fetch(dsn.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": authHeader(dsn) },
      body,
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Monitoring must never take the app down with it.
  }
};
