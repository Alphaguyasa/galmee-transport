/**
 * Galmee kit: the Ethiopian holiday calendar every app plans its busy weeks around.
 *
 * Self-contained (only ./eth-calendar), so every Galmee app copies src/lib/galmee unchanged.
 *
 * Three kinds of date:
 * - Ethiopian-calendar holidays (Enkutatash, Meskel, Timket, Adwa, ...): exact, from the Ethiopian date.
 * - Orthodox feasts tied to Fasika (Easter): exact, from the Julian Easter rule (valid 1900-2099).
 * - Muslim holidays (Eid al-Fitr, Eid al-Adha, Mawlid): follow the moon and are announced a day or two before,
 *   so they come from a table and are marked `expected` until the date is past. Years outside the table simply
 *   have no Muslim holidays listed, never a guess.
 *
 * `samePeriodLastYear` is the contract the holiday reports use: "the weeks around this feast, one year ago".
 * All dates are Addis Ababa calendar days as YYYY-MM-DD.
 */
import { ethToIso, isoToJdn, jdnToIso, type EthLang } from "./eth-calendar";

export type HolidayCode =
  | "genna"
  | "timket"
  | "adwa"
  | "abiy_tsom"
  | "siklet"
  | "fasika"
  | "labour_day"
  | "patriots_day"
  | "derg_downfall"
  | "enkutatash"
  | "meskel"
  | "eid_al_fitr"
  | "eid_al_adha"
  | "mawlid";

export type HolidayKind = "orthodox" | "muslim" | "national";

export type Holiday = {
  code: HolidayCode;
  /** Gregorian day, YYYY-MM-DD (Addis Ababa). */
  day: string;
  kind: HolidayKind;
  /** Public holiday (shops and offices close) or only a season marker (start of the Great Lent). */
  publicHoliday: boolean;
  /** true while the date still depends on the moon being sighted. */
  expected: boolean;
};

export const HOLIDAY_NAMES: Record<HolidayCode, Record<EthLang, string>> = {
  genna: { en: "Christmas (Genna)", am: "ገና", om: "Qillee" },
  timket: { en: "Epiphany (Timket)", am: "ጥምቀት", om: "Cuuphaa" },
  adwa: { en: "Adwa Victory Day", am: "የዓድዋ ድል በዓል", om: "Ayyaana Injifannoo Adwaa" },
  abiy_tsom: { en: "Great Lent begins", am: "ዐቢይ ጾም ይጀምራል", om: "Soomni Guddaan jalqaba" },
  siklet: { en: "Good Friday (Siklet)", am: "ስቅለት", om: "Siqlee" },
  fasika: { en: "Easter (Fasika)", am: "ፋሲካ", om: "Faasikaa" },
  labour_day: { en: "Labour Day", am: "የሠራተኞች ቀን", om: "Guyyaa Hojjettootaa" },
  patriots_day: { en: "Patriots' Victory Day", am: "የአርበኞች ቀን", om: "Guyyaa Gootota Biyyaa" },
  derg_downfall: { en: "Downfall of the Derg", am: "ግንቦት 20", om: "Guyyaa Kufaatii Dergii" },
  enkutatash: { en: "New Year (Enkutatash)", am: "እንቁጣጣሽ", om: "Bara Haaraa" },
  meskel: { en: "Finding of the True Cross (Meskel)", am: "መስቀል", om: "Masqala" },
  eid_al_fitr: { en: "Eid al-Fitr", am: "ዒድ አል ፈጥር", om: "Iid Al Fitri" },
  eid_al_adha: { en: "Eid al-Adha (Arafa)", am: "ዒድ አል አድሐ (አረፋ)", om: "Iid Al Adhaa (Arafaa)" },
  mawlid: { en: "Mawlid", am: "መውሊድ", om: "Mawliida" },
};

/**
 * Muslim holidays as observed in Ethiopia (Gregorian). Extend this table each year once the dates are
 * announced; a missing year lists none rather than a wrong date.
 */
export const MUSLIM_HOLIDAYS: Readonly<Record<number, Partial<Record<"eid_al_fitr" | "eid_al_adha" | "mawlid", string>>>> = {
  2025: { eid_al_fitr: "2025-03-30", eid_al_adha: "2025-06-06", mawlid: "2025-09-04" },
  2026: { eid_al_fitr: "2026-03-20", eid_al_adha: "2026-05-27", mawlid: "2026-08-25" },
  2027: { eid_al_fitr: "2027-03-10", eid_al_adha: "2027-05-16", mawlid: "2027-08-14" },
  2028: { eid_al_fitr: "2028-02-27", eid_al_adha: "2028-05-05", mawlid: "2028-08-03" },
  2029: { eid_al_fitr: "2029-02-14", eid_al_adha: "2029-04-24", mawlid: "2029-07-24" },
};

function isoDate(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function addDays(iso: string, days: number): string {
  return jdnToIso(isoToJdn(iso) + days);
}

/** Orthodox Easter (Fasika) as a Gregorian day. Julian computus + 13 days, valid for 1900-2099. */
export function fasikaDay(year: number): string {
  if (!Number.isInteger(year) || year < 1900 || year > 2099) throw new RangeError("year_out_of_range");
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  // Julian calendar date -> Gregorian: +13 days between 1900-03-01 and 2100-02-28.
  return addDays(isoDate(year, month, day), 13);
}

/** The Ethiopian year whose Meskerem falls in this Gregorian year's September. */
function ethYearStartingIn(gregYear: number): number {
  return gregYear - 7;
}

/**
 * Every holiday in a Gregorian year, sorted by day. `today` (YYYY-MM-DD) decides whether a Muslim holiday is
 * still `expected`; leave it out and every Muslim holiday from the table counts as expected.
 */
export function holidaysForYear(year: number, today?: string): Holiday[] {
  const easter = fasikaDay(year);
  const ethJan = ethYearStartingIn(year) - 1; // Ethiopian year running January to early September
  const ethSep = ethYearStartingIn(year);
  const list: Holiday[] = [
    // Genna is Julian 25 December, which stays on Gregorian 7 January for 1901-2099.
    { code: "genna", day: isoDate(year, 1, 7), kind: "orthodox", publicHoliday: true, expected: false },
    { code: "timket", day: ethToIso({ year: ethJan, month: 5, day: 11 }), kind: "orthodox", publicHoliday: true, expected: false },
    { code: "adwa", day: ethToIso({ year: ethJan, month: 6, day: 23 }), kind: "national", publicHoliday: true, expected: false },
    { code: "abiy_tsom", day: addDays(easter, -55), kind: "orthodox", publicHoliday: false, expected: false },
    { code: "siklet", day: addDays(easter, -2), kind: "orthodox", publicHoliday: true, expected: false },
    { code: "fasika", day: easter, kind: "orthodox", publicHoliday: true, expected: false },
    { code: "labour_day", day: isoDate(year, 5, 1), kind: "national", publicHoliday: true, expected: false },
    { code: "patriots_day", day: isoDate(year, 5, 5), kind: "national", publicHoliday: true, expected: false },
    { code: "derg_downfall", day: isoDate(year, 5, 28), kind: "national", publicHoliday: true, expected: false },
    { code: "enkutatash", day: ethToIso({ year: ethSep, month: 1, day: 1 }), kind: "national", publicHoliday: true, expected: false },
    { code: "meskel", day: ethToIso({ year: ethSep, month: 1, day: 17 }), kind: "orthodox", publicHoliday: true, expected: false },
  ];
  const muslim = MUSLIM_HOLIDAYS[year] ?? {};
  for (const code of ["eid_al_fitr", "eid_al_adha", "mawlid"] as const) {
    const day = muslim[code];
    if (day) list.push({ code, day, kind: "muslim", publicHoliday: true, expected: today === undefined || day >= today });
  }
  return list.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : x.code < y.code ? -1 : 1));
}

/** One holiday's day in a Gregorian year, or null (a Muslim holiday outside the table). */
export function holidayDay(code: HolidayCode, year: number): string | null {
  return holidaysForYear(year).find((h) => h.code === code)?.day ?? null;
}

/** Holidays from `fromDay` to `toDay` inclusive, across year boundaries. */
export function holidaysBetween(fromDay: string, toDay: string, today?: string): Holiday[] {
  if (fromDay > toDay) return [];
  const y0 = Number(fromDay.slice(0, 4));
  const y1 = Number(toDay.slice(0, 4));
  const out: Holiday[] = [];
  for (let y = y0; y <= y1; y++) {
    for (const h of holidaysForYear(y, today)) if (h.day >= fromDay && h.day <= toDay) out.push(h);
  }
  return out;
}

export type HolidayWindow = {
  code: HolidayCode;
  /** The holiday being planned for. */
  holidayDay: string;
  /** The same holiday one year earlier. */
  lastYearDay: string;
  /** Inclusive range around last year's holiday: `daysBefore` days before it through `daysAfter` days after. */
  fromDay: string;
  toDay: string;
};

/**
 * "Same period last year" for a holiday: the weeks around the same feast one year earlier, by the feast's own
 * date (Fasika moves by up to five weeks, so the same Gregorian dates would compare the wrong weeks).
 * Returns null when last year's date is not known (a Muslim holiday outside the table).
 */
export function samePeriodLastYear(
  code: HolidayCode,
  year: number,
  opts: { daysBefore?: number; daysAfter?: number } = {},
): HolidayWindow | null {
  const daysBefore = opts.daysBefore ?? 21;
  const daysAfter = opts.daysAfter ?? 0;
  if (!Number.isInteger(daysBefore) || !Number.isInteger(daysAfter) || daysBefore < 0 || daysAfter < 0 || daysBefore > 90 || daysAfter > 30) {
    throw new RangeError("window_out_of_range");
  }
  const now = holidayDay(code, year);
  const last = holidayDay(code, year - 1);
  if (!now || !last) return null;
  return { code, holidayDay: now, lastYearDay: last, fromDay: addDays(last, -daysBefore), toDay: addDays(last, daysAfter) };
}

/** Holidays whose day falls within `leadDays` after `today` (inclusive), soonest first: what to plan for now. */
export function upcomingHolidays(today: string, leadDays = 21): Holiday[] {
  return holidaysBetween(today, addDays(today, leadDays), today);
}

export const HOLIDAY_STRINGS: Record<EthLang, { title: string; today: string; tomorrow: string; inDays: string; moon: string }> = {
  en: { title: "Holidays ahead", today: "Today", tomorrow: "Tomorrow", inDays: "In {n} days", moon: "Day depends on the moon" },
  am: { title: "የሚመጡ በዓላት", today: "ዛሬ", tomorrow: "ነገ", inDays: "ከ{n} ቀን በኋላ", moon: "ቀኑ በጨረቃ ይወሰናል" },
  om: { title: "Ayyaanota dhufan", today: "Har'a", tomorrow: "Boru", inDays: "Guyyaa {n} booda", moon: "Guyyaan ji'aan murtaa'a" },
};

export type HolidayAheadItem = Holiday & { name: string; daysAway: number; when: string };

/** What the "holidays ahead" card shows: upcoming holidays with their name and "in N days" in the owner's language. */
export function holidayAheadItems(today: string, lang: EthLang, leadDays = 21): HolidayAheadItem[] {
  const s = HOLIDAY_STRINGS[lang];
  return upcomingHolidays(today, leadDays).map((h) => {
    const daysAway = isoToJdn(h.day) - isoToJdn(today);
    const when = daysAway === 0 ? s.today : daysAway === 1 ? s.tomorrow : s.inDays.replace("{n}", String(daysAway));
    return { ...h, name: HOLIDAY_NAMES[h.code][lang], daysAway, when };
  });
}
