type BusRow = { vehicleId: string; plate: string; name: string | null; departures: number; seats: number; tickets: number; ticketTotal: number; onboardCash: number };

/**
 * The bus report lists buses with a departure. One that only went out on hire, or only had fuel or costs, belongs there too,
 * else its money is in the total and nowhere below it. `seen` holds the buses that had any of those.
 */
export function withQuietBuses(rows: readonly BusRow[], vehicles: readonly { id: string; plate: string; name: string | null }[], ...seen: { has(id: string): boolean }[]): BusRow[] {
  const listed = new Set(rows.map((r) => r.vehicleId));
  const quiet = vehicles.filter((v) => !listed.has(v.id) && seen.some((s) => s.has(v.id)));
  return [...rows, ...quiet.map((v) => ({ vehicleId: v.id, plate: v.plate, name: v.name, departures: 0, seats: 0, tickets: 0, ticketTotal: 0, onboardCash: 0 }))];
}
