/**
 * Messages a business sends from its own phone: every row opens the SMS app with the number and the words filled in, and
 * the list remembers on this phone which ones were opened. It needs no paid SMS service. Whoever sends sees the text first.
 * Self-contained: other Galmee apps copy src/lib/galmee unchanged.
 */
import type { EthLang } from "./eth-calendar";

export type PhoneMessage = {
  /** Stable for one message, with the day it is about ("lesson:<id>:2026-12-24"), so tomorrow's reminder starts unsent. */
  key: string;
  name: string;
  detail: string;
  phone: string | null;
  text: string;
};
export type PhoneMessageGroup = { title: string; rows: PhoneMessage[] };

const KEEP_DAYS = 30;

/** The number as an SMS app takes it, or null when it cannot be one. */
export function smsNumber(phone: string | null | undefined): string | null {
  const n = (phone ?? "").replace(/[^0-9+]/g, "");
  return /^\+?[0-9]{9,15}$/.test(n) ? n : null;
}

export function smsHref(phone: string, text: string): string {
  return `sms:${phone}?body=${encodeURIComponent(text)}`;
}

/** What this phone remembers: message key -> day it was opened. Anything unreadable or older than a month is forgotten. */
export function readSent(raw: string | null, today: string): Map<string, string> {
  try {
    const oldest = new Date(Date.parse(today) - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
    const all = Object.entries(JSON.parse(raw ?? "{}") as Record<string, unknown>);
    return new Map(all.filter((e): e is [string, string] => typeof e[1] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e[1]) && e[1] >= oldest));
  } catch {
    return new Map();
  }
}

export const writeSent = (sent: ReadonlyMap<string, string>): string => JSON.stringify(Object.fromEntries(sent));

/** "08:00" as people say it: 2 o'clock in the morning. The 24-hour time stays beside it. */
export function saidTime(hhmm: string, lang: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = (h + 6) % 12 || 12;
  const part = h >= 6 && h < 12 ? 0 : h >= 12 && h < 18 ? 1 : 2;
  const words = { am: ["ጠዋት", "ከሰዓት", "ማታ"], om: ["ganama", "waaree booda", "galgala"] }[lang];
  const min = String(m).padStart(2, "0");
  return words ? `${words[part]} ${hour}:${min} (${hhmm})` : hhmm;
}

type Strings = { send: string; share: string; sms: string; again: string; sent: string; undo: string; noPhone: string; progress: (done: number, all: number) => string; show: string; hint: string };
const STRINGS: Record<EthLang, Strings> = {
  en: { send: "Send by SMS", share: "Share", sms: "Open SMS", again: "Open again", sent: "Opened", undo: "Not sent", noPhone: "No phone number", progress: (d, a) => `${d} of ${a} done`, show: "Read the message", hint: "Each message opens in the SMS app of this phone with the number and the words filled in. You press send there; your phone plan pays for it." },
  am: { send: "በኤስኤምኤስ ላክ", share: "አጋራ", sms: "ኤስኤምኤስ ክፈት", again: "እንደገና ክፈት", sent: "ተከፍቷል", undo: "አልተላከም", noPhone: "ስልክ ቁጥር የለም", progress: (d, a) => `ከ${a} ውስጥ ${d} ተጠናቋል`, show: "መልእክቱን አንብብ", hint: "እያንዳንዱ መልእክት ቁጥሩና ጽሑፉ ተሞልቶ በዚህ ስልክ የኤስኤምኤስ መተግበሪያ ውስጥ ይከፈታል። ላክ የሚለውን እዚያ ይጫኑ፤ ክፍያው ከስልክዎ ሂሳብ ነው።" },
  om: { send: "SMS'n ergi", share: "Qoodi", sms: "SMS bani", again: "Ammas bani", sent: "Banameera", undo: "Hin ergamne", noPhone: "Lakkoofsi bilbilaa hin jiru", progress: (d, a) => `${a} keessaa ${d} xumurameera`, show: "Ergaa dubbisi", hint: "Ergaan tokkoon tokkoon isaa lakkoofsa fi barreeffama guutee appii SMS bilbila kanaa keessatti banama. Achitti ergi tuqi; kaffaltiin isaa herrega bilbila keessanii irraati." },
};

export function phoneMessageStrings(lang: string): Strings {
  return STRINGS[lang as EthLang] ?? STRINGS.en;
}
