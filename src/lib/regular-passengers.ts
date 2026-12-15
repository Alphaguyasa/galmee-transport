/**
 * Regular passengers: everyone who bought tickets with a phone number in the period, most trips
 * first, with their name as last given, the routes they ride and their last trip. Built from the
 * tickets themselves; there is no separate passenger book.
 */

export type PassengerTicket = { phone: string | null; name: string | null; route: string; departsAt: string; fare: number };
export type RegularPassenger = { phone: string; name: string | null; trips: number; spent: number; routes: string[]; lastTrip: string };

/** Same person whatever spacing or +251 / 0 prefix was typed. */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("251") && digits.length === 12) return `0${digits.slice(3)}`;
  if (digits.length === 9 && (digits.startsWith("9") || digits.startsWith("7"))) return `0${digits}`;
  return digits;
}

export function regularPassengers(tickets: readonly PassengerTicket[], minTrips = 2): RegularPassenger[] {
  const people = new Map<string, { phone: string; name: string | null; nameAt: number; trips: number; spent: number; routes: Map<string, number>; last: number; lastIso: string }>();
  for (const t of tickets) {
    if (!t.phone) continue;
    const key = phoneKey(t.phone);
    if (key.length < 9) continue;
    const at = Date.parse(t.departsAt);
    if (Number.isNaN(at)) continue;
    const p = people.get(key) ?? { phone: key, name: null, nameAt: -Infinity, trips: 0, spent: 0, routes: new Map(), last: -Infinity, lastIso: t.departsAt };
    p.trips += 1;
    p.spent += Number.isFinite(t.fare) ? t.fare : 0;
    p.routes.set(t.route, (p.routes.get(t.route) ?? 0) + 1);
    if (t.name?.trim() && at >= p.nameAt) {
      p.name = t.name.trim();
      p.nameAt = at;
    }
    if (at > p.last) {
      p.last = at;
      p.lastIso = t.departsAt;
    }
    people.set(key, p);
  }
  return [...people.values()]
    .filter((p) => p.trips >= minTrips)
    .sort((a, b) => b.trips - a.trips || b.last - a.last)
    .map((p) => ({
      phone: p.phone,
      name: p.name,
      trips: p.trips,
      spent: Math.round(p.spent * 100) / 100,
      routes: [...p.routes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([r]) => r),
      lastTrip: p.lastIso,
    }));
}
