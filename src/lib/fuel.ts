/** Fuel log: the same rules as the database (`tr_fuel_judge`), for lists that show many fills at once. */

export type FuelFill = {
  id: string;
  busId: string;
  day: string;
  createdAt: string;
  litres: number;
  cost: number;
  odoKm: number | null;
  station: string | null;
  note: string | null;
  km: number | null;
  litresPer100: number | null;
  birrPerKm: number | null;
  /** What the flag compares: litres per 100 km with two odometer readings, else litres per day. */
  rate: number | null;
  rateKind: "l100" | "lpd" | null;
};

/** A fill this far above the bus's own usual is worth a question. */
export const FLAG_ABOVE = 1.25;
export const MIN_EARLIER_FILLS = 5;
const WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const byTime = (a: FuelFill, b: FuelFill) => a.day.localeCompare(b.day) || a.createdAt.localeCompare(b.createdAt);

export type JudgedFill = FuelFill & { usual: number | null; flagged: boolean; abovePct: number | null };

/**
 * One bus's fills with the flag: rate more than 25% above the median of the bus's same-kind rates in the 30 days
 * before, and only once 5 fills came before it. `fills` must be all of the bus's fills, or its newest ones: the
 * oldest few of a cut list may miss their flag. Newest first.
 */
export function judgeFills(fills: readonly FuelFill[]): JudgedFill[] {
  const sorted = [...fills].sort(byTime);
  return sorted
    .map((f, i) => {
      const since = Date.parse(f.day) - WINDOW_DAYS * DAY_MS;
      const before = sorted.slice(0, i);
      const rates = before.flatMap((p) => (p.rate !== null && p.rateKind === f.rateKind && Date.parse(p.day) >= since ? [p.rate] : []));
      const usual = before.length >= MIN_EARLIER_FILLS && f.rateKind ? median(rates) : null;
      const flagged = usual !== null && f.rate !== null && f.rate > usual * FLAG_ABOVE;
      return { ...f, usual, flagged, abovePct: pctAbove(f.rate, usual) };
    })
    .reverse();
}

/** Whole percent above the usual, or null when it is not above or there is no usual yet. */
export function pctAbove(rate: number | null, usual: number | null): number | null {
  if (rate === null || usual === null || usual <= 0 || rate <= usual) return null;
  return Math.round((rate / usual - 1) * 100);
}

export type BusFuel = { busId: string; fills: number; litres: number; cost: number; km: number; birrPerKm: number | null };

/** Per bus: litres and birr in the period, and birr per km over the fills that have a distance. */
export function fuelByBus(fills: readonly FuelFill[]): Map<string, BusFuel> {
  const out = new Map<string, BusFuel & { kmCost: number }>();
  for (const f of fills) {
    const b = out.get(f.busId) ?? { busId: f.busId, fills: 0, litres: 0, cost: 0, km: 0, kmCost: 0, birrPerKm: null };
    b.fills++;
    b.litres += f.litres;
    b.cost += f.cost;
    if (f.km !== null) {
      b.km += f.km;
      b.kmCost += f.cost;
    }
    out.set(f.busId, b);
  }
  return new Map(
    [...out].map(([id, { kmCost, ...b }]) => [
      id,
      { ...b, litres: round2(b.litres), cost: round2(b.cost), birrPerKm: b.km > 0 ? round2(kmCost / b.km) : null },
    ]),
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Litres per week for the last `weeks` weeks (7 days each, ending today), oldest first. */
export function weeklyLitres(fills: readonly Pick<FuelFill, "day" | "litres">[], today: string, weeks = 8): number[] {
  const out = Array<number>(weeks).fill(0);
  for (const f of fills) {
    const ago = Math.floor((Date.parse(today) - Date.parse(f.day)) / DAY_MS / 7);
    if (ago >= 0 && ago < weeks) out[weeks - 1 - ago] += f.litres;
  }
  return out.map(round2);
}

/** The birr to offer for `litres` at the price of the bus's last fill, or null without one. */
export function suggestCost(litres: number, last: { litres: number; cost: number } | null): number | null {
  if (!last || last.litres <= 0 || !Number.isFinite(litres) || litres <= 0) return null;
  return Math.round((litres * last.cost) / last.litres);
}

export type FuelVerdict = { flagged: boolean; rate: number | null; usual: number | null };

/** What `tr_log_fuel` answers, read without trusting its shape. */
export function fuelVerdict(data: unknown): FuelVerdict {
  const d = (data ?? {}) as { flagged?: unknown; this_rate?: unknown; median?: unknown };
  const num = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
  return { flagged: d.flagged === true, rate: num(d.this_rate), usual: num(d.median) };
}
