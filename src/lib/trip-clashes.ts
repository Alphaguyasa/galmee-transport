import { median } from "@/lib/fuel";

/**
 * A bus or driver planned on a second trip before the first can be over. How long a trip takes comes from the
 * departed and arrived times recorded on that route in the last weeks; a route without enough of them is not judged.
 */

export type TimedTrip = { routeId: string; departedAt: string | null; arrivedAt: string | null };

const MIN_TRIPS = 3;
/** Shorter or longer than this is a button pressed late or by mistake, not a trip. */
const SHORTEST = 10;
const LONGEST = 24 * 60;

/** Usual minutes from departure to arrival per route (the median, so a few forgotten arrivals do not move it), to the nearest 5. */
export function usualMinutes(trips: readonly TimedTrip[]): Map<string, number> {
  const byRoute = new Map<string, number[]>();
  for (const t of trips) {
    if (!t.departedAt || !t.arrivedAt) continue;
    const minutes = (Date.parse(t.arrivedAt) - Date.parse(t.departedAt)) / 60_000;
    if (!(minutes >= SHORTEST && minutes <= LONGEST)) continue;
    byRoute.set(t.routeId, [...(byRoute.get(t.routeId) ?? []), minutes]);
  }
  return new Map([...byRoute].flatMap(([route, m]) => (m.length >= MIN_TRIPS ? [[route, Math.round((median(m) ?? 0) / 5) * 5] as const] : [])));
}

export type PlannedTrip = { id: string; routeId: string; destination: string; vehicleId: string; vehicle: string; driverId: string | null; driver: string | null; departsAt: string; status: string };

export type TripClash = {
  what: "bus" | "driver";
  name: string;
  first: { id: string; departsAt: string; destination: string };
  next: { id: string; departsAt: string; destination: string };
  /** Usual minutes of the first trip. */
  minutes: number;
};

/**
 * Pairs of trips one after the other where the second leaves before the first usually arrives. Cancelled trips do not
 * count, nor does a first trip that has already arrived. A driver who stays on his bus is reported once, as the bus.
 */
export function tripClashes(departures: readonly PlannedTrip[], usual: ReadonlyMap<string, number>): TripClash[] {
  const live = departures.filter((d) => d.status !== "cancelled").sort((a, b) => a.departsAt.localeCompare(b.departsAt));
  const out: TripClash[] = [];
  const seen = new Set<string>();
  const walk = (what: TripClash["what"], idOf: (d: PlannedTrip) => string | null, nameOf: (d: PlannedTrip) => string) => {
    const last = new Map<string, PlannedTrip>();
    for (const next of live) {
      const id = idOf(next);
      if (!id) continue;
      const first = last.get(id);
      last.set(id, next);
      if (!first || first.status === "arrived" || (next.status !== "scheduled" && next.status !== "boarding")) continue;
      const minutes = usual.get(first.routeId);
      if (minutes === undefined || Date.parse(next.departsAt) - Date.parse(first.departsAt) >= minutes * 60_000) continue;
      const pair = `${first.id} ${next.id}`;
      if (seen.has(pair)) continue;
      seen.add(pair);
      const trip = (d: PlannedTrip) => ({ id: d.id, departsAt: d.departsAt, destination: d.destination });
      out.push({ what, name: nameOf(next), first: trip(first), next: trip(next), minutes });
    }
  };
  walk("bus", (d) => d.vehicleId, (d) => d.vehicle);
  walk("driver", (d) => d.driverId, (d) => d.driver ?? "");
  return out.sort((a, b) => a.next.departsAt.localeCompare(b.next.departsAt));
}
