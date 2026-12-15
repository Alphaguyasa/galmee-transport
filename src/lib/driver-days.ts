/**
 * Driver days: per driver and day, the trips driven, from the first departure to the last arrival,
 * and the hours on the road in between; days longer than LONG_DAY_HOURS are flagged. Uses the
 * recorded departed/arrived times, falling back to the scheduled time when departure was not marked.
 */

export const LONG_DAY_HOURS = 14;

export type DriverTrip = { driverId: string | null; driver: string | null; day: string; departsAt: string; departedAt: string | null; arrivedAt: string | null; status: string };
export type DriverDay = { driverId: string; driver: string; day: string; trips: number; start: string; end: string | null; hours: number | null; long: boolean };

export function driverDays(trips: readonly DriverTrip[]): DriverDay[] {
  const days = new Map<string, { driverId: string; driver: string; day: string; trips: number; start: number; startIso: string; end: number; endIso: string | null; open: boolean }>();
  for (const t of trips) {
    if (!t.driverId || t.status === "cancelled") continue;
    const startIso = t.departedAt ?? t.departsAt;
    const start = Date.parse(startIso);
    if (Number.isNaN(start)) continue;
    const k = `${t.driverId}|${t.day}`;
    const row = days.get(k) ?? { driverId: t.driverId, driver: t.driver ?? "", day: t.day, trips: 0, start, startIso, end: -Infinity, endIso: null, open: false };
    row.trips += 1;
    if (start < row.start) {
      row.start = start;
      row.startIso = startIso;
    }
    const end = t.arrivedAt ? Date.parse(t.arrivedAt) : NaN;
    if (Number.isNaN(end)) row.open = true;
    else if (end > row.end) {
      row.end = end;
      row.endIso = t.arrivedAt;
    }
    days.set(k, row);
  }
  return [...days.values()]
    .map((r) => {
      const hours = r.endIso && r.end > r.start ? Math.round(((r.end - r.start) / 3_600_000) * 10) / 10 : null;
      return { driverId: r.driverId, driver: r.driver, day: r.day, trips: r.trips, start: r.startIso, end: r.endIso, hours, long: hours !== null && hours > LONG_DAY_HOURS };
    })
    .sort((a, b) => b.day.localeCompare(a.day) || Number(b.long) - Number(a.long) || (b.hours ?? 0) - (a.hours ?? 0) || a.driver.localeCompare(b.driver));
}
