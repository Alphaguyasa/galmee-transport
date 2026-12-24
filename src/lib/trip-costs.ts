/** What a trip costs in cash: paid by the crew from the fares collected on the bus, or by the counter from its drawer. */
export const COST_KINDS = ["allowance", "toll", "loading", "repair", "fuel", "other"] as const;
export type CostKind = (typeof COST_KINDS)[number];
export const PAID_FROM = ["onboard", "office"] as const;
export type PaidFrom = (typeof PAID_FROM)[number];

export type TripCost = { kind: CostKind; amount: number; paidFrom: PaidFrom; struckOut: boolean };

const cents = (n: number) => Math.round(n * 100);

/** Birr paid from the bus, from the drawer and together; what was struck out does not count. */
export function costTotals(costs: readonly TripCost[]): { onboard: number; office: number; total: number } {
  const sum = (from: PaidFrom) => costs.reduce((s, c) => (c.struckOut || c.paidFrom !== from ? s : s + cents(c.amount)), 0);
  const [onboard, office] = [sum("onboard"), sum("office")];
  return { onboard: onboard / 100, office: office / 100, total: (onboard + office) / 100 };
}

/** Birr per kind, the largest first; what was struck out does not count. */
export function costsByKind(costs: readonly TripCost[]): { kind: CostKind; count: number; total: number }[] {
  const lines = new Map<CostKind, { count: number; cents: number }>();
  for (const c of costs) {
    if (c.struckOut) continue;
    const line = lines.get(c.kind) ?? { count: 0, cents: 0 };
    lines.set(c.kind, { count: line.count + 1, cents: line.cents + cents(c.amount) });
  }
  return [...lines].map(([kind, l]) => ({ kind, count: l.count, total: l.cents / 100 })).sort((a, b) => b.total - a.total);
}

/** Costs of a period per bus, without fuel: litres and birr of fuel are kept in the fuel book and would count twice. */
export function costsByBus(costs: readonly (TripCost & { vehicleId: string })[]): Map<string, number> {
  const buses = new Map<string, number>();
  for (const c of costs) if (!c.struckOut && c.kind !== "fuel") buses.set(c.vehicleId, (buses.get(c.vehicleId) ?? 0) + cents(c.amount));
  return new Map([...buses].map(([id, n]) => [id, n / 100]));
}

/** The same per route, for costs written down on a departure; what belongs to no departure is in the total of the period only. */
export function costsByRoute(costs: readonly (TripCost & { routeId: string | null })[]): Map<string, number> {
  return costsByBus(costs.filter((c) => c.routeId !== null).map((c) => ({ ...c, vehicleId: c.routeId! })));
}

/** What one trip on a route leaves on average (tickets and parcels less the costs of the trips), or null without a trip. */
export function perTrip(route: { departures: number; ticketTotal: number; parcelTotal: number }, costs: number): number | null {
  return route.departures > 0 ? Math.round((cents(route.ticketTotal) + cents(route.parcelTotal) - cents(costs)) / route.departures) / 100 : null;
}
