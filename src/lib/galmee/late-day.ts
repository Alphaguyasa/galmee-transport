/**
 * Galmee kit: what the end-of-day screen says about money that was taken without a network and reached the server on
 * a later day. Most of it counts on the day it was taken; when that day was closed already, it counts on the day it
 * arrived. Pure functions; the rows come from `late_entries`.
 */
import { addisDay, formatEthDay, type EthLang } from "./eth-calendar";

export type LateRow = {
  ref_table: string;
  client_ref: string;
  amount: number | string | null;
  taken_at: string;
  arrived_at: string;
  on_taken_day: boolean;
  reason: string | null;
  user_id: string | null;
};

export type LateEntry = { key: string; amount: number | null; takenAt: string; arrivedAt: string; reason: string | null; userId: string | null };

/** One entry writes several rows (a sale, its payment, the debt): the first of these says what it was worth. */
const RANK = ["sales", "tr_tickets", "tr_parcels", "ht_stay_charges", "payments"];
const rank = (table: string) => (RANK.indexOf(table) + 1 || RANK.length + 1);

/** The entries that count on `day` although they arrived later, and those of earlier days that count here instead. */
export function lateDay(rows: readonly LateRow[], day: string): { cameLater: LateEntry[]; fromEarlier: LateEntry[] } {
  const best = new Map<string, LateRow>();
  for (const r of rows) {
    const had = best.get(r.client_ref);
    if (!had || rank(r.ref_table) < rank(had.ref_table)) best.set(r.client_ref, r);
  }
  const all = [...best.values()].sort((a, b) => a.taken_at.localeCompare(b.taken_at));
  const entry = (r: LateRow): LateEntry => ({ key: r.client_ref, amount: r.amount === null ? null : Number(r.amount), takenAt: r.taken_at, arrivedAt: r.arrived_at, reason: r.reason, userId: r.user_id });
  return {
    cameLater: all.filter((r) => r.on_taken_day && addisDay(new Date(r.taken_at)) === day).map(entry),
    fromEarlier: all.filter((r) => !r.on_taken_day && addisDay(new Date(r.arrived_at)) === day).map(entry),
  };
}

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Addis_Ababa" });
export const lateClock = (iso: string) => CLOCK.format(new Date(iso));
export const lateMoment = (iso: string, lang: EthLang) => `${formatEthDay(addisDay(new Date(iso)), lang, false)} ${lateClock(iso)}`;

type Strings = {
  cameLater: (n: number) => string;
  cameLaterWhy: string;
  fromEarlier: (n: number) => string;
  taken: (when: string) => string;
  sent: (when: string) => string;
  reason: Record<string, string>;
  more: (n: number) => string;
};

const STRINGS: Record<EthLang, Strings> = {
  en: {
    cameLater: (n) => (n === 1 ? "1 entry came later" : `${n} entries came later`),
    cameLaterWhy: "Taken on this day without internet and sent on a later day. The figures of this day hold it.",
    fromEarlier: (n) => (n === 1 ? "1 entry of an earlier day counts here" : `${n} entries of an earlier day count here`),
    taken: (when) => `taken ${when}`,
    sent: (when) => `sent ${when}`,
    reason: { closed: "that day was already closed", too_old: "more than 3 days old", future: "the phone’s clock was ahead" },
    more: (n) => `and ${n} more`,
  },
  am: {
    cameLater: (n) => `${n} መዝገብ ዘግይቶ ደረሰ`,
    cameLaterWhy: "በዚህ ቀን ያለ ኢንተርኔት ተመዝግቦ በሌላ ቀን የተላከ። በዚህ ቀን ሂሳብ ውስጥ ተካቷል።",
    fromEarlier: (n) => `ያለፈ ቀን ${n} መዝገብ እዚህ ተቆጥሯል`,
    taken: (when) => `የተመዘገበው ${when}`,
    sent: (when) => `የተላከው ${when}`,
    reason: { closed: "ያ ቀን አስቀድሞ ተዘግቶ ነበር", too_old: "ከ3 ቀን በላይ ያለፈው", future: "የስልኩ ሰዓት ቀድሞ ነበር" },
    more: (n) => `እና ሌሎች ${n}`,
  },
  om: {
    cameLater: (n) => `Galmeen ${n} booda gahe`,
    cameLaterWhy: "Guyyaa kana interneetii malee galmaa'ee guyyaa biraa kan ergame. Herrega guyyaa kanaa keessa jira.",
    fromEarlier: (n) => `Galmeen guyyaa darbee ${n} asitti lakkaa'ame`,
    taken: (when) => `kan galmaa'e ${when}`,
    sent: (when) => `kan ergame ${when}`,
    reason: { closed: "guyyaan sun dursee cufameera", too_old: "guyyaa 3 ol kan darbe", future: "sa'aatiin bilbilaa dursee ture" },
    more: (n) => `fi kan biraa ${n}`,
  },
};

export function lateDayStrings(lang: string): Strings {
  return lang === "am" || lang === "om" ? STRINGS[lang] : STRINGS.en;
}
