/**
 * Numbers the way people type them. A comma is for thousands in Ethiopia ("1,250.50"), but a phone keyboard in another
 * language offers it as the decimal point ("12,5"). Read wrongly, 1,250 birr becomes 1.25 or 12,5 kg becomes 125.
 * So: a comma before exactly three digits groups thousands; before one or two digits it is the decimal point; anything
 * else is not guessed and stays invalid.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */

/** The same number with a point for decimals and no grouping; text that is not clearly a number comes back as it was. */
export function plainNumber(text: string): string {
  const s = text.replace(/\s/g, "");
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(s)) return s.replace(/,/g, "");
  if (/^\d+,\d{1,2}$/.test(s) || /^0,\d+$/.test(s)) return s.replace(",", ".");
  return /^\d*\.?\d+$/.test(s) ? s : text;
}

/** For a schema: z.preprocess(plainTyped, z.coerce.number()...). Leaves everything but text alone. */
export const plainTyped = (v: unknown): unknown => (typeof v === "string" ? plainNumber(v) : v);

/** What was typed as a number of at most `decimals` decimals, 0 or more; null when it is empty or not a number. */
export function typedNumber(text: string, decimals = 2): number | null {
  const s = plainNumber(text);
  const m = /^\d{1,12}(?:\.(\d+))?$/.exec(s);
  return m && (m[1]?.length ?? 0) <= decimals ? Number(s) : null;
}
