/**
 * Scheduling a day like an earlier one: the earlier day's departures (cancelled ones left out)
 * become the plan for the new day at the same clock times, with the same route, bus, driver and
 * fare. A departure the new day already has (same route, bus and time) is not planned twice.
 */

export type DayDeparture = { routeId: string; vehicleId: string; driverId: string | null; time: string; fare: number; status: string };
export type PlannedDeparture = { route: string; vehicle: string; driver: string; departsAt: string; fare: number };

const key = (d: { routeId: string; vehicleId: string; time: string }) => `${d.routeId}|${d.vehicleId}|${d.time}`;

export function planCopy(source: readonly DayDeparture[], existing: readonly DayDeparture[], toDay: string): PlannedDeparture[] {
  const taken = new Set(existing.filter((d) => d.status !== "cancelled").map(key));
  const out: PlannedDeparture[] = [];
  for (const d of [...source].sort((a, b) => a.time.localeCompare(b.time))) {
    if (d.status === "cancelled" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) continue;
    const k = key(d);
    if (taken.has(k)) continue;
    taken.add(k);
    out.push({ route: d.routeId, vehicle: d.vehicleId, driver: d.driverId ?? "", departsAt: `${toDay}T${d.time}:00+03:00`, fare: d.fare });
  }
  return out;
}
