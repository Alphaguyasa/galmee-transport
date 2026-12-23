/**
 * Change at the till. Only an aid for the person at the counter: nothing of it is recorded, the drawer figure comes
 * from the sale. Worked out in santim so 0.1 + 0.2 never shows up in somebody's change.
 * Needs only typed-number.ts beside it: other Galmee apps copy src/lib/galmee unchanged.
 */

import { typedNumber } from "./typed-number";

/** Sums people make up from 10, 50, 100 and 200 birr notes. */
const STEPS = [10, 50, 100, 200, 500, 1000] as const;

const santim = (birr: number) => Math.round(birr * 100);

/** "500", "1,000", "47.5" as typed; null when it is not an amount. */
export function parseGiven(text: string): number | null {
  const given = typedNumber(text);
  return given !== null && given < 10_000_000 ? given : null;
}

/** What to give back, or how much is missing; null while nothing useful is typed. */
export function changeFor(total: number, given: number | null): { back: number } | { missing: number } | null {
  if (given === null || given === 0 || total <= 0) return null;
  const diff = santim(given) - santim(total);
  return diff >= 0 ? { back: diff / 100 } : { missing: -diff / 100 };
}

/** Amounts a customer is likely to hand over for this total: the next round sums, smallest first. */
export function likelyGiven(total: number, max = 4): number[] {
  if (total <= 0) return [];
  const sums = new Set<number>();
  for (const step of STEPS) {
    if (step === 10 && total >= 100) continue; // nobody counts out tens for a bigger sale
    if (step === 1000 && total <= 500) continue;
    const up = Math.ceil(santim(total) / santim(step)) * step;
    if (santim(up) !== santim(total)) sums.add(up);
  }
  return [...sums].sort((a, b) => a - b).slice(0, max);
}

const STRINGS = {
  en: { given: "Cash given (optional)", birr: "birr", back: "Give back", missing: (amount: string) => `${amount} is missing` },
  am: { given: "የተቀበሉት ጥሬ ገንዘብ (አማራጭ)", birr: "ብር", back: "መልስ", missing: (amount: string) => `${amount} ይጎድላል` },
  om: { given: "Maallaqa kenname (filannoo)", birr: "qarshii", back: "Deebii", missing: (amount: string) => `${amount} hir'ata` },
};

export function changeStrings(lang: string) {
  return STRINGS[lang === "am" || lang === "om" ? lang : "en"];
}
