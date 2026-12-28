/** One day's sales, line by line: for a seller's own evening count, and for checking payments that never touch the drawer. */

export type DigitalMethod = "telebirr" | "cbe_birr" | "bank";
export type SaleLine = {
  id: string;
  /** A charter payment never goes through a seller's drawer. */
  kind: "ticket" | "parcel" | "standby" | "charter";
  at: string;
  sellerId: string;
  amount: number;
  method: string;
  /** Tickets sold on the bus are handed in with the bus, not by the seller. */
  onboard: boolean;
};

const cents = (n: number) => Math.round(n * 100);
/** Birr of any lines, added up in cents. */
export const moneySum = (lines: readonly { amount: number }[]) => lines.reduce((s, l) => s + cents(l.amount), 0) / 100;

/**
 * What a seller should have in the drawer, counted the way the office counts it: cash for tickets sold at the office,
 * parcels and standby places still waiting, less trip costs paid from the drawer and cash given back for sales of
 * earlier days.
 */
export function sellerDay(lines: readonly SaleLine[], drawerCosts: number, givenBack = 0) {
  const office = lines.filter((l) => !l.onboard);
  const cash = moneySum(office.filter((l) => l.method === "cash"));
  const other = office.filter((l) => l.method !== "cash");
  const count = (kind: SaleLine["kind"]) => office.filter((l) => l.kind === kind).length;
  return {
    toHandIn: (cents(cash) - cents(drawerCosts) - cents(givenBack)) / 100,
    cash,
    costs: drawerCosts,
    givenBack,
    /** Paid by phone or bank, per method, the largest first. */
    other: [...new Set(other.map((l) => l.method))]
      .map((method) => ({ method, total: moneySum(other.filter((l) => l.method === method)) }))
      .sort((a, b) => b.total - a.total),
    onboard: moneySum(lines.filter((l) => l.onboard && l.method === "cash")),
    tickets: count("ticket"),
    parcels: count("parcel"),
    standby: count("standby"),
  };
}

const DIGITAL: readonly DigitalMethod[] = ["telebirr", "cbe_birr", "bank"];

/** Payments of the day by phone or bank, per method in the order they came in, as they stand in the bank's or Telebirr's own list. */
export function digitalPayments<T extends SaleLine>(lines: readonly T[]): { method: DigitalMethod; total: number; lines: T[] }[] {
  return DIGITAL.flatMap((method) => {
    const own = lines.filter((l) => l.method === method).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
    return own.length ? [{ method, total: moneySum(own), lines: own }] : [];
  });
}

/** How far the check is: what was found, and the birr nobody has found yet. */
export function foundSoFar(lines: readonly { id: string; amount: number }[], ticked: ReadonlySet<string>): { found: number; missing: number } {
  const open = lines.filter((l) => !ticked.has(l.id));
  return { found: lines.length - open.length, missing: moneySum(open) };
}

/** Ticks kept on the phone, per day; anything unreadable counts as none. */
export function parseTicks(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}
