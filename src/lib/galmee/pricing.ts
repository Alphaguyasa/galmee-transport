/**
 * Galmee's monthly prices in birr, one table for every place a price is shown (pitch sheet, landing pages,
 * subscription screen). Basic = the everyday features, Plus = the extras. Annual = 10 months.
 * Coffee is sold per harvest season (about 6 months), not per month.
 */
export const GALMEE_PRICES = {
  pharmacy: { basic: 600, plus: 1200 },
  wholesale: { basic: 500, plus: 1000 },
  clinic: { basic: 800, plus: 1800 },
  school: { basic: 900, plus: 2000 },
  hotel: { basic: 600, plus: 1400 },
  garage: { basic: 400, plus: 900 },
  transport: { basic: 900, plus: 2000 },
  coffee: { basic: 4000, plus: 8000 },
  driving: { basic: 500, plus: 1100 },
  rentals: { basic: 400, plus: 900 },
} as const;

export type GalmeeTrade = keyof typeof GALMEE_PRICES;

/** Months charged for a year paid at once. */
export const ANNUAL_MONTHS = 10;

/** "1,200" — how a price is written on paper. */
export function formatBirr(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}
