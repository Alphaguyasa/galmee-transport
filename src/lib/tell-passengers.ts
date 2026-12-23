/** Who to write to when a bus is late or something changes: one message per phone, with all seats sold to it. */
export const SITUATIONS = ["late15", "late30", "late60", "late120", "boarding", "off"] as const;
export type Situation = (typeof SITUATIONS)[number];

export const minutesLate = (s: Situation): number | null => (s.startsWith("late") ? Number(s.slice(4)) : null);
export const situationOf = (raw: string | undefined): Situation => SITUATIONS.find((s) => s === raw) ?? "late30";

type Sold = { seat: number; phone: string | null; name: string | null };
export type Told = { phone: string | null; name: string | null; seats: number[] };

/** Passengers without a phone come last, each on a line of their own: somebody has to find them at the station. */
export function onePerPhone(tickets: readonly Sold[]): Told[] {
  const byPhone = new Map<string, Told>();
  const without: Told[] = [];
  for (const t of [...tickets].sort((a, b) => a.seat - b.seat)) {
    if (!t.phone) {
      without.push({ phone: null, name: t.name, seats: [t.seat] });
      continue;
    }
    const known = byPhone.get(t.phone);
    if (known) {
      known.seats.push(t.seat);
      known.name ??= t.name;
    } else byPhone.set(t.phone, { phone: t.phone, name: t.name, seats: [t.seat] });
  }
  return [...byPhone.values(), ...without];
}
