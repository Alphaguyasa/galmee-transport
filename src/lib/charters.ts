export const CHARTER_STATUSES = ["quote", "confirmed", "done", "cancelled"] as const;
export type CharterStatus = (typeof CHARTER_STATUSES)[number];

type Hire = { status: CharterStatus; startsAt: string; endsAt: string; balance: number };

/** Three lists: what is coming or asked for, what still has to be paid after the trip, and the rest. */
export function sortCharters<T extends Hire>(charters: readonly T[], now: number = Date.now()): { ahead: T[]; unpaid: T[]; past: T[] } {
  const over = (c: T) => Date.parse(c.endsAt) < now;
  const ahead = charters.filter((c) => c.status === "confirmed" || (c.status === "quote" && !over(c)));
  const unpaid = charters.filter((c) => c.status === "done" && c.balance > 0);
  const taken = new Set([...ahead, ...unpaid]);
  return {
    ahead: ahead.sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    unpaid: unpaid.sort((a, b) => a.endsAt.localeCompare(b.endsAt)),
    past: charters.filter((c) => !taken.has(c)).sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
  };
}

type Trip = { id: string; vehicleId: string; departsAt: string; status: string };
export type HiredBus = { vehicleId: string; startsAt: string; endsAt: string };

/** Departures planned with a bus that is away on a hire at that moment. */
export function hiredTrips<T extends Trip>(departures: readonly T[], hired: readonly HiredBus[]): T[] {
  return departures.filter(
    (d) => (d.status === "scheduled" || d.status === "boarding") && hired.some((h) => h.vehicleId === d.vehicleId && h.startsAt <= d.departsAt && d.departsAt < h.endsAt),
  );
}

/** Instants from the database and from the form are written differently; compared as text they must look the same. */
export const instant = (value: string) => new Date(value).toISOString();
