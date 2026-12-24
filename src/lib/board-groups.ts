/** The departures board as the ticket window needs it: buses that can still be sold on top, whatever left below. */

type Trip = { status: string };

/** Keeps the order given. When nothing is left to sell (an earlier day), everything stays in one list. */
export function boardGroups<T extends Trip>(trips: readonly T[]): { open: T[]; road: T[]; done: T[] } {
  const open = trips.filter((t) => t.status === "scheduled" || t.status === "boarding");
  if (open.length === 0) return { open: [...trips], road: [], done: [] };
  return {
    open,
    road: trips.filter((t) => t.status === "departed"),
    done: trips.filter((t) => t.status === "arrived" || t.status === "cancelled"),
  };
}

/** Each route on the board once, by name. */
export function boardRoutes(trips: readonly { routeId: string; origin: string; destination: string }[]): { id: string; label: string }[] {
  const routes = new Map(trips.map((t) => [t.routeId, `${t.origin} → ${t.destination}`]));
  return [...routes].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));
}
