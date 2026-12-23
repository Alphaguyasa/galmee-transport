/**
 * The driver's settlement for one trip: what was sold at the office and on the bus, how it was
 * paid, the parcels carried, and the cash the bus crew must hand over (tickets sold on board and
 * paid in cash). Built from the departure's tickets and parcels; nothing is stored.
 */

import { costsByKind, costTotals, type CostKind, type TripCost } from "@/lib/trip-costs";

export type SettlementTicket = { channel: "office" | "onboard"; method: string; fare: number };
export type SettlementParcel = { fee: number; method: string };

export type MethodLine = { method: string; count: number; total: number };
export type TripSettlement = {
  office: { count: number; total: number };
  onboard: { count: number; total: number; byMethod: MethodLine[] };
  parcels: { count: number; total: number };
  /** Paid by the crew from the cash collected on board, the largest kind first. */
  paidOnBoard: { kind: CostKind; count: number; total: number }[];
  /** Cash collected on board less what was paid from it: what the driver or conductor hands over at the office. */
  cashToHandOver: number;
  /** Paid beyond what was collected: what the office owes the crew. */
  owedToCrew: number;
  total: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const amount = (n: number) => (Number.isFinite(n) ? n : 0);

export function tripSettlement(tickets: readonly SettlementTicket[], parcels: readonly SettlementParcel[], costs: readonly TripCost[] = []): TripSettlement {
  let officeCount = 0;
  let officeTotal = 0;
  let onboardCount = 0;
  let onboardTotal = 0;
  const methods = new Map<string, MethodLine>();
  for (const t of tickets) {
    const fare = amount(t.fare);
    if (t.channel === "onboard") {
      onboardCount += 1;
      onboardTotal += fare;
      const line = methods.get(t.method) ?? { method: t.method, count: 0, total: 0 };
      line.count += 1;
      line.total += fare;
      methods.set(t.method, line);
    } else {
      officeCount += 1;
      officeTotal += fare;
    }
  }
  const parcelTotal = parcels.reduce((sum, p) => sum + amount(p.fee), 0);
  const byMethod = [...methods.values()]
    .map((m) => ({ ...m, total: round2(m.total) }))
    .sort((a, b) => (a.method === "cash" ? -1 : b.method === "cash" ? 1 : b.total - a.total));
  const left = round2((methods.get("cash")?.total ?? 0) - costTotals(costs).onboard);
  return {
    office: { count: officeCount, total: round2(officeTotal) },
    onboard: { count: onboardCount, total: round2(onboardTotal), byMethod },
    parcels: { count: parcels.length, total: round2(parcelTotal) },
    paidOnBoard: costsByKind(costs.filter((c) => c.paidFrom === "onboard")),
    cashToHandOver: Math.max(left, 0),
    owedToCrew: Math.max(-left, 0),
    total: round2(officeTotal + onboardTotal + parcelTotal),
  };
}
