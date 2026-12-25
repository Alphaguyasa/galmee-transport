/**
 * Galmee kit: the business's message-timing settings (quiet hours and which holidays it keeps).
 *
 * Mirrors the core table `tenant_notify_settings` and its RPCs `tenant_notify_settings_get` / `_set`:
 * - quiet hours: no scheduled message (summary, reminder, tip) from `quietFrom` until `quietTo` the next morning.
 *   Receipts and other messages a person asked for are never held. Bounds: start 19:00-23:00, end 06:00-08:00.
 * - holidays kept: on those holidays reminders and tips wait until the next morning; the evening summary still
 *   comes. This is a business-hours setting chosen by the owner, never inferred, and never about any person.
 *
 * Self-contained (only ./eth-calendar for the language type), so every Galmee app copies src/lib/galmee unchanged.
 */
import type { EthLang } from "./eth-calendar";

export type Observance = "islamic" | "orthodox" | "both" | "none";
export const OBSERVANCES: readonly Observance[] = ["none", "orthodox", "islamic", "both"];

export type NotifySettings = { quietFrom: string; quietTo: string; observance: Observance };
export const NOTIFY_DEFAULTS: NotifySettings = { quietFrom: "21:00", quietTo: "06:30", observance: "none" };

const half = (fromH: number, toH: number) => {
  const out: string[] = [];
  for (let m = fromH * 60; m <= toH * 60; m += 30) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return out;
};
/** Choices for the start of quiet hours, every half hour from 19:00 to 23:00. */
export const QUIET_FROM_OPTIONS = half(19, 23);
/** Choices for the end of quiet hours, every half hour from 06:00 to 08:00. */
export const QUIET_TO_OPTIONS = half(6, 8);

/** "21:00:00" or "21:00" -> "21:00"; anything else -> null. */
export function toHhMm(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d(\.\d+)?)?$/.exec(value);
  return m ? `${m[1]}:${m[2]}` : null;
}

function isObservance(v: unknown): v is Observance {
  return typeof v === "string" && (OBSERVANCES as readonly string[]).includes(v);
}

/** The settings from a `tenant_notify_settings_get` row (or none), with the defaults filled in. */
export function fromRow(row: { quiet_from?: unknown; quiet_to?: unknown; observance?: unknown } | null | undefined): NotifySettings {
  return {
    quietFrom: toHhMm(row?.quiet_from) ?? NOTIFY_DEFAULTS.quietFrom,
    quietTo: toHhMm(row?.quiet_to) ?? NOTIFY_DEFAULTS.quietTo,
    observance: isObservance(row?.observance) ? row.observance : NOTIFY_DEFAULTS.observance,
  };
}

/** Checks a form submission against the same bounds as the database; null when anything is off. */
export function parseNotifySettings(input: { quietFrom?: unknown; quietTo?: unknown; observance?: unknown }): NotifySettings | null {
  const quietFrom = toHhMm(input.quietFrom);
  const quietTo = toHhMm(input.quietTo);
  if (!quietFrom || !quietTo || !isObservance(input.observance)) return null;
  if (quietFrom < "19:00" || quietFrom > "23:00" || quietTo < "06:00" || quietTo > "08:00") return null;
  return { quietFrom, quietTo, observance: input.observance };
}

export type NotifyStrings = {
  title: string;
  intro: string;
  quietFrom: string;
  quietTo: string;
  quietHint: string;
  holidaysLabel: string;
  holidaysHint: string;
  observance: Record<Observance, string>;
  save: string;
  saving: string;
  saved: string;
  error: string;
  offline: string;
  readOnly: string;
};

export const NOTIFY_STRINGS: Record<EthLang, NotifyStrings> = {
  en: {
    title: "Message times",
    intro: "When Galmee may send your business's scheduled Telegram messages (summaries, reminders, tips).",
    quietFrom: "Quiet from",
    quietTo: "Until next morning",
    quietHint: "Nothing scheduled is sent in these hours. Receipts and answers to questions still go at once.",
    holidaysLabel: "Holidays your business keeps",
    holidaysHint: "On these holidays reminders and tips wait until the next morning. The evening summary still comes.",
    observance: {
      none: "None (no change on holidays)",
      orthodox: "Orthodox holidays (Genna, Timket, Fasika, Meskel)",
      islamic: "Muslim holidays (Eid al-Fitr, Eid al-Adha)",
      both: "Both",
    },
    save: "Save",
    saving: "Saving…",
    saved: "Saved.",
    error: "Could not save. Try again.",
    offline: "No connection. Try again when you are online.",
    readOnly: "Only the owner or a manager can change these.",
  },
  am: {
    title: "የመልእክት ሰዓቶች",
    intro: "ገልሜ የድርጅትዎን የታቀዱ የቴሌግራም መልእክቶች (ማጠቃለያ፣ ማስታወሻ፣ ምክር) መቼ መላክ እንደሚችል።",
    quietFrom: "ጸጥታ ከ",
    quietTo: "እስከ ጠዋት",
    quietHint: "በእነዚህ ሰዓቶች ምንም የታቀደ መልእክት አይላክም። ደረሰኝና ለጥያቄ የሚሰጥ መልስ ግን ወዲያው ይሄዳል።",
    holidaysLabel: "ድርጅትዎ የሚያከብራቸው በዓላት",
    holidaysHint: "በእነዚህ በዓላት ማስታወሻና ምክር እስከ ማግስቱ ጠዋት ይጠብቃሉ። የምሽቱ ማጠቃለያ ግን ይመጣል።",
    observance: {
      none: "የለም (በበዓል ምንም አይቀየርም)",
      orthodox: "የኦርቶዶክስ በዓላት (ገና፣ ጥምቀት፣ ፋሲካ፣ መስቀል)",
      islamic: "የሙስሊም በዓላት (ዒድ አል ፈጥር፣ ዒድ አል አድሐ)",
      both: "ሁለቱም",
    },
    save: "አስቀምጥ",
    saving: "በማስቀመጥ ላይ…",
    saved: "ተቀምጧል።",
    error: "ማስቀመጥ አልተቻለም። እንደገና ይሞክሩ።",
    offline: "ግንኙነት የለም። ሲገናኙ እንደገና ይሞክሩ።",
    readOnly: "ይህን መቀየር የሚችሉት ባለቤቱ ወይም ሥራ አስኪያጅ ብቻ ናቸው።",
  },
  om: {
    title: "Yeroo ergaa",
    intro: "Galmee yoom ergaa Telegram karoorfame daldala keessanii (cuunfaa, yaadachiisa, gorsa) erguu akka danda'u.",
    quietFrom: "Callisa irraa",
    quietTo: "Hanga ganama",
    quietHint: "Sa'aatii kana keessa ergaan karoorfame hin ergamu. Nagaheen fi deebiin gaaffii garuu yeruma sana deema.",
    holidaysLabel: "Ayyaanota daldalli keessan kabaju",
    holidaysHint: "Ayyaanota kana irratti yaadachiisni fi gorsi hanga ganama itti aanuutti eegu. Cuunfaan galgalaa garuu ni dhufa.",
    observance: {
      none: "Hin jiru (ayyaana irratti jijjiiramni hin jiru)",
      orthodox: "Ayyaanota Ortodoksii (Qillee, Cuuphaa, Faasikaa, Masqala)",
      islamic: "Ayyaanota Musliimaa (Iid Al Fitri, Iid Al Adhaa)",
      both: "Lamaanuu",
    },
    save: "Olkaa'i",
    saving: "Olkaa'aa jira…",
    saved: "Olkaa'ameera.",
    error: "Olkaa'uun hin danda'amne. Irra deebi'ii yaali.",
    offline: "Walqunnamtiin hin jiru. Yeroo walqunnamtan irra deebi'ii yaali.",
    readOnly: "Kana kan jijjiiru abbaa qabeenyaa ykn hoogganaa qofa.",
  },
};
