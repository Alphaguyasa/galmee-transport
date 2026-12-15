/** The day's money at a glance, for the summary message an owner gets from the office. */
export type CashRow = { kind: "seller" | "vehicle"; label: string; tickets: number; parcels: number; sold: number; handed: number; short: number };
export type CashDaySummary = { sold: number; handed: number; short: number; tickets: number; parcels: number; shortRows: { label: string; short: number }[] };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Totals of the day's reconciliation: seller rows hold office tickets and parcels, bus rows the
 * tickets sold on board, so adding all rows counts each sale once. Only shortages are listed,
 * biggest first.
 */
export function cashDaySummary(rows: readonly CashRow[]): CashDaySummary {
  let sold = 0;
  let handed = 0;
  let short = 0;
  let tickets = 0;
  let parcels = 0;
  const shortRows: { label: string; short: number }[] = [];
  for (const r of rows) {
    sold += r.sold;
    handed += r.handed;
    tickets += r.tickets;
    parcels += r.parcels;
    if (r.short > 0) {
      short += r.short;
      shortRows.push({ label: r.label, short: round2(r.short) });
    }
  }
  shortRows.sort((a, b) => b.short - a.short || a.label.localeCompare(b.label));
  return { sold: round2(sold), handed: round2(handed), short: round2(short), tickets, parcels, shortRows };
}
