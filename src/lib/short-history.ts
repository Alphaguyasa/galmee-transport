/** One seller's or bus's end-of-day line from the reconciliation. */
export type DayLine = { day: string; kind: "seller" | "vehicle"; id: string; label: string; expected: number; handed: number; short: number };

export type ShortDay = { day: string; expected: number; handed: number; short: number };

export type ShortHistoryRow = {
  id: string;
  kind: "seller" | "vehicle";
  label: string;
  /** Days with sales or a handover in the window. */
  days: number;
  /** Days that ended with less handed in than expected. */
  shortDays: number;
  expected: number;
  handed: number;
  /** Net over the window: positive = still short, negative = handed in more than expected. */
  short: number;
  /** Their days, newest first. */
  history: ShortDay[];
};

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Shortage history per seller (and per bus for on-board cash) from daily reconciliation lines:
 * how many days they worked, on how many they came up short and by how much in total.
 * The people short most often come first, then by amount.
 */
export function shortHistory(lines: DayLine[]): ShortHistoryRow[] {
  const by = new Map<string, ShortHistoryRow>();
  for (const l of lines) {
    const key = `${l.kind}:${l.id}`;
    const r = by.get(key) ?? { id: l.id, kind: l.kind, label: l.label, days: 0, shortDays: 0, expected: 0, handed: 0, short: 0, history: [] };
    r.days++;
    if (cents(l.short) > 0) r.shortDays++;
    r.expected = cents(r.expected + l.expected);
    r.handed = cents(r.handed + l.handed);
    r.short = cents(r.short + l.short);
    r.history.push({ day: l.day, expected: l.expected, handed: l.handed, short: cents(l.short) });
    by.set(key, r);
  }
  const rows = [...by.values()];
  for (const r of rows) r.history.sort((a, b) => b.day.localeCompare(a.day));
  return rows.sort((a, b) => b.shortDays - a.shortDays || b.short - a.short || a.label.localeCompare(b.label));
}
