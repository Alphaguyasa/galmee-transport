/**
 * What each seller sold in a period and how it was paid. Cash is counted every evening; a payment written down as
 * Telebirr or bank is not, so a seller with a far larger share of those than the others is worth a look.
 */

export type SoldLine = { sellerId: string; kind: "ticket" | "parcel"; amount: number; method: string };
export type SellerTotal = { sellerId: string; tickets: number; parcels: number; total: number; cash: number; other: number; otherPct: number; flagged: boolean };

/** Flagged from this many percentage points above everybody else together, and only with enough sales to mean something. */
export const SHARE_ABOVE = 20;
export const MIN_SALES = 20;

const pct = (part: number, all: number) => (all > 0 ? Math.round((part / all) * 1000) / 10 : 0);

/** Biggest seller first. Amounts are added in cents. */
export function sellerTotals(lines: readonly SoldLine[]): SellerTotal[] {
  const by = new Map<string, { tickets: number; parcels: number; cash: number; other: number }>();
  for (const l of lines) {
    const row = by.get(l.sellerId) ?? { tickets: 0, parcels: 0, cash: 0, other: 0 };
    row[l.kind === "ticket" ? "tickets" : "parcels"] += 1;
    row[l.method === "cash" ? "cash" : "other"] += Math.round(l.amount * 100);
    by.set(l.sellerId, row);
  }
  const rows = [...by];
  const all = rows.reduce((s, [, r]) => ({ cash: s.cash + r.cash, other: s.other + r.other }), { cash: 0, other: 0 });
  return rows
    .map(([sellerId, r]) => {
      const others = { cash: all.cash - r.cash, other: all.other - r.other };
      const otherPct = pct(r.other, r.cash + r.other);
      const compared = others.cash + others.other > 0;
      return {
        sellerId, tickets: r.tickets, parcels: r.parcels, total: (r.cash + r.other) / 100, cash: r.cash / 100, other: r.other / 100, otherPct,
        flagged: compared && r.tickets + r.parcels >= MIN_SALES && otherPct - pct(others.other, others.cash + others.other) >= SHARE_ABOVE,
      };
    })
    .sort((a, b) => b.total - a.total || a.sellerId.localeCompare(b.sellerId));
}
