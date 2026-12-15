/**
 * Voided tickets review: per seller, tickets sold and voided in the period with the share and
 * the money taken off; sellers voiding more than VOID_FLAG_PCT of their tickets are flagged. A
 * voided ticket is money that left the books, so the owner looks at who voids and why.
 */

export const VOID_FLAG_PCT = 5;

export type ReviewTicket = { soldBy: string | null; fare: number; voided: boolean };
export type SellerVoids = { sellerId: string | null; sold: number; voided: number; voidedAmount: number; pct: number; flagged: boolean };

export function voidReview(tickets: readonly ReviewTicket[]): SellerVoids[] {
  const by = new Map<string, SellerVoids>();
  for (const t of tickets) {
    const k = t.soldBy ?? "";
    const row = by.get(k) ?? { sellerId: t.soldBy, sold: 0, voided: 0, voidedAmount: 0, pct: 0, flagged: false };
    row.sold += 1;
    if (t.voided) {
      row.voided += 1;
      row.voidedAmount += Number.isFinite(t.fare) ? t.fare : 0;
    }
    by.set(k, row);
  }
  return [...by.values()]
    .map((r) => {
      const pct = r.sold > 0 ? Math.round((r.voided / r.sold) * 1000) / 10 : 0;
      return { ...r, voidedAmount: Math.round(r.voidedAmount * 100) / 100, pct, flagged: r.voided > 0 && pct > VOID_FLAG_PCT };
    })
    .sort((a, b) => b.pct - a.pct || b.voided - a.voided || b.sold - a.sold);
}
