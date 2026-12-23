type Target = { id: string; routeId: string; fare: number; status: string; seats: number; sold: number; departsAt: string };

/**
 * Where a passenger can be moved: still open departures of the same route and fare with a free seat, soonest first,
 * and another seat of the same bus on top. The database checks all of it again.
 */
export function moveTargets<T extends Target>(departures: readonly T[], from: { departureId: string; routeId: string; fare: number }): T[] {
  return departures
    .filter((d) => d.routeId === from.routeId && (d.status === "scheduled" || d.status === "boarding") && d.sold < d.seats && (d.id === from.departureId || d.fare === from.fare))
    .sort((a, b) => Number(b.id === from.departureId) - Number(a.id === from.departureId) || a.departsAt.localeCompare(b.departsAt));
}
