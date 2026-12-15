/**
 * Which departure times fill and which run half empty: per route and clock time, the trips that
 * ran in the period, seats sold on average and how full they were. Cancelled trips are left out.
 */

export type TimedDeparture = { routeId: string; origin: string; destination: string; time: string; seats: number; sold: number; status: string };

export type TimeSlot = { time: string; trips: number; avgSold: number; fill: number | null; emptySeats: number };
export type RouteTimes = { routeId: string; origin: string; destination: string; slots: TimeSlot[] };

export const LOW_FILL = 40;
export const FULL_FILL = 90;

export function departureTimes(departures: readonly TimedDeparture[]): RouteTimes[] {
  const routes = new Map<string, { origin: string; destination: string; slots: Map<string, { trips: number; sold: number; seats: number }> }>();
  for (const d of departures) {
    if (d.status === "cancelled") continue;
    const route = routes.get(d.routeId) ?? { origin: d.origin, destination: d.destination, slots: new Map() };
    const slot = route.slots.get(d.time) ?? { trips: 0, sold: 0, seats: 0 };
    slot.trips += 1;
    slot.sold += d.sold;
    slot.seats += d.seats;
    route.slots.set(d.time, slot);
    routes.set(d.routeId, route);
  }
  return [...routes.entries()]
    .map(([routeId, r]) => ({
      routeId,
      origin: r.origin,
      destination: r.destination,
      slots: [...r.slots.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([time, s]) => ({
          time,
          trips: s.trips,
          avgSold: Math.round((s.sold / s.trips) * 10) / 10,
          fill: s.seats > 0 ? Math.round((s.sold / s.seats) * 100) : null,
          emptySeats: Math.max(0, s.seats - s.sold),
        })),
    }))
    .sort((a, b) => `${a.origin} ${a.destination}`.localeCompare(`${b.origin} ${b.destination}`));
}
