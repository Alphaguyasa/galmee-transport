/**
 * The owner's morning look: yesterday per bus — trips, tickets, takings, how full the bus ran,
 * and any cash short at the end-of-day count — so the leaks are checked before the first
 * departure. Built from the bus report and the reconciliation; nothing is stored.
 */

export type BusDay = { vehicleId: string; plate: string; name: string | null; departures: number; seats: number; tickets: number; ticketTotal: number };
export type VehicleCount = { vehicleId: string | null; short: number };

export type YesterdayBus = { vehicleId: string; label: string; departures: number; tickets: number; takings: number; fill: number | null; short: number };
export type YesterdayBrief = { buses: YesterdayBus[]; takings: number; tickets: number; short: number; shortBuses: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function yesterdayBrief(buses: readonly BusDay[], counts: readonly VehicleCount[]): YesterdayBrief {
  const shortBy = new Map<string, number>();
  for (const c of counts) if (c.vehicleId && c.short > 0) shortBy.set(c.vehicleId, (shortBy.get(c.vehicleId) ?? 0) + c.short);
  const rows = buses
    .filter((b) => b.departures > 0 || b.tickets > 0 || shortBy.has(b.vehicleId))
    .map((b) => ({
      vehicleId: b.vehicleId,
      label: b.name ? `${b.name} (${b.plate})` : b.plate,
      departures: b.departures,
      tickets: b.tickets,
      takings: round2(b.ticketTotal),
      fill: b.seats > 0 ? Math.round((b.tickets / b.seats) * 100) : null,
      short: round2(shortBy.get(b.vehicleId) ?? 0),
    }))
    // Short buses first (that is what to ask about), then the biggest takings.
    .sort((a, b) => b.short - a.short || b.takings - a.takings || a.label.localeCompare(b.label));
  return {
    buses: rows,
    takings: round2(rows.reduce((s, r) => s + r.takings, 0)),
    tickets: rows.reduce((s, r) => s + r.tickets, 0),
    short: round2(rows.reduce((s, r) => s + r.short, 0)),
    shortBuses: rows.filter((r) => r.short > 0).length,
  };
}
