/**
 * A proforma: the written price offer an office or an NGO asks for before it buys. It is made and kept on the phone
 * only, it is not a receipt and not an invoice for tax. Self-contained, so every Galmee app copies it unchanged.
 */
import { shareAmount } from "./balance-share";
import { formatEthDay, isoToEth, type EthLang } from "./eth-calendar";
import { typedNumber } from "./typed-number";

export const VAT_PERCENT = 15;
export const VAT_WAYS = ["none", "added", "included"] as const;
export const VALID_DAYS = [7, 15, 30] as const;
export const MAX_LINES = 100;
export type VatWay = (typeof VAT_WAYS)[number];

/** Amounts stay as they were typed, so a half written number is not changed under the finger. */
export type ProformaLine = { name: string; qty: string; price: string };
export type Proforma = { /** The page it was started from with items filled in; "" for an empty one. */ source: string; number: string; customer: string; about: string; lines: ProformaLine[]; vat: VatWay; validDays: number; tin: string; note: string; lang: EthLang };

export const emptyLine = (): ProformaLine => ({ name: "", qty: "1", price: "" });

/** "P-190414-1": the Ethiopian day it is made on, then a number for that day. */
export function proformaNumber(ethDay: { year: number; month: number; day: number }, nth: number): string {
  const two = (n: number) => String(n % 100).padStart(2, "0");
  return `P-${two(ethDay.year)}${two(ethDay.month)}${two(ethDay.day)}-${nth}`;
}

export function newProforma(input: { source?: string; customer?: string; number: string; lang: EthLang; about?: string; lines?: ProformaLine[]; tin?: string; note?: string; vat?: VatWay }): Proforma {
  return { source: input.source ?? "", number: input.number, customer: input.customer ?? "", about: input.about ?? "", lines: input.lines?.length ? input.lines : [emptyLine()], vat: input.vat ?? "none", validDays: 15, tin: input.tin ?? "", note: input.note ?? "", lang: input.lang };
}

/** One of the business's own prices. `find` is what else it can be found by: a name in another language, a code. */
export type KnownPrice = { name: string; price: number; find?: string };

/** Up to this many prices are picked from a list; more are looked up by typing. */
export const LIST_PRICES = 30;

/** The prices that have every typed word, those that begin with the first word before the rest. */
export function findPrices(prices: readonly KnownPrice[], typed: string, limit = 8): { found: KnownPrice[]; more: number } {
  const words = typed.trim().toLocaleLowerCase("en").split(/\s+/).filter(Boolean);
  if (words.length === 0) return { found: [], more: 0 };
  const starts: KnownPrice[] = [];
  const rest: KnownPrice[] = [];
  for (const p of prices) {
    const text = `${p.name} ${p.find ?? ""}`.toLocaleLowerCase("en");
    if (words.every((w) => text.includes(w))) (text.startsWith(words[0]) ? starts : rest).push(p);
  }
  const all = [...starts, ...rest];
  return { found: all.slice(0, limit), more: Math.max(0, all.length - limit) };
}

export type CountedLine = { name: string; qty: number; price: number; total: number };

/** The lines that can be printed: a name, a quantity above zero and a price. `open` counts lines started but not finished. */
export function countedLines(lines: readonly ProformaLine[]): { lines: CountedLine[]; open: number } {
  const done: CountedLine[] = [];
  let open = 0;
  for (const l of lines) {
    const name = l.name.trim();
    const qty = typedNumber(l.qty, 3);
    const price = typedNumber(l.price, 2);
    if (name && qty !== null && qty > 0 && price !== null) done.push({ name, qty, price, total: Math.round(qty * price * 100) / 100 });
    else if (name || l.price.trim()) open++;
  }
  return { lines: done, open };
}

/** `net` + `vat` = `total`, to the cent, whichever way the prices were given. */
export function proformaTotals(lines: readonly CountedLine[], way: VatWay): { net: number; vat: number; total: number } {
  const sum = lines.reduce((s, l) => s + Math.round(l.total * 100), 0);
  if (way === "none") return { net: sum / 100, vat: 0, total: sum / 100 };
  if (way === "added") {
    const vat = Math.round((sum * VAT_PERCENT) / 100);
    return { net: sum / 100, vat: vat / 100, total: (sum + vat) / 100 };
  }
  const net = Math.round((sum * 100) / (100 + VAT_PERCENT));
  return { net: net / 100, vat: (sum - net) / 100, total: sum / 100 };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Which one is on the screen: the kept one, unless the page was opened with other items filled in. */
export const currentProforma = (kept: Proforma | null, start: Proforma): Proforma => (kept && (start.source === "" || kept.source === start.source) ? kept : start);

/** A new one after `last`, with what belongs to the business carried over: its TIN, conditions, VAT and language. */
export function nextProforma(last: Proforma, day: string): Proforma {
  const today = proformaNumber(isoToEth(day), 1);
  const [, before, nth] = /^(.*)-(\d+)$/.exec(last.number) ?? [];
  const number = before === today.replace(/-1$/, "") ? `${before}-${Number(nth) + 1}` : today;
  return newProforma({ number, lang: last.lang, tin: last.tin, note: last.note, vat: last.vat });
}

/** What was kept on the phone, or null when it is missing or not one of ours. */
export function readProforma(raw: string | null): Proforma | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<Proforma>;
    if (!p || typeof p !== "object" || !Array.isArray(p.lines) || typeof p.number !== "string") return null;
    const lines = p.lines.slice(0, MAX_LINES).map((l) => ({ name: text(l?.name, 200), qty: text(l?.qty, 20), price: text(l?.price, 20) }));
    return {
      source: text(p.source, 200),
      number: text(p.number, 40),
      customer: text(p.customer, 200),
      about: text(p.about, 200),
      lines: lines.length ? lines : [emptyLine()],
      vat: VAT_WAYS.find((w) => w === p.vat) ?? "none",
      validDays: VALID_DAYS.find((d) => d === p.validDays) ?? 15,
      tin: text(p.tin, 40),
      note: text(p.note, 1000),
      lang: (["am", "om", "en"] as const).find((l) => l === p.lang) ?? "en",
    };
  } catch {
    return null;
  }
}

type Words = {
  title: string; intro: string; number: string; customer: string; about: string; aboutHint: string; items: string; item: string; line: (n: number) => string; qty: string; price: string; total: string; add: string; remove: (n: number) => string; known: string; noPrice: string; morePrices: (n: number) => string;
  vat: string; none: string; added: string; included: string; valid: string; days: (n: number) => string; tin: string; note: string; noteHint: string; language: string; print: string; fresh: string; freshSure: string; open: (n: number) => string; empty: string; kept: string;
  /** On the paper. */
  paper: string; to: string; from: string; date: string; validUntil: string; net: string; vatLine: string; all: string; not: string; signed: string; share: string;
};
const WORDS: Record<EthLang, Words> = {
  en: {
    title: "Proforma", intro: "The price offer an office asks for before it buys. Fill it in, then print it or save it as PDF.", number: "Number", customer: "For (name of the office or person)", about: "About", aboutHint: "For example the days or the event", items: "Items", item: "What", line: (n) => `Item ${n}`, qty: "Quantity", price: "Price of one", total: "Total", add: "Add an item", remove: (n) => `Remove item ${n}`, known: "From your prices", noPrice: "No price with that name. Add it as an item of your own.", morePrices: (n) => `${n} more. Write more of the name.`,
    vat: "VAT 15%", none: "Not mentioned", added: "Added on top", included: "Already in the prices", valid: "Valid for", days: (n) => `${n} days`, tin: "Your TIN", note: "Conditions", noteHint: "For example how to pay, or what is included", language: "Language of the paper", print: "Print or save as PDF", fresh: "Start a new one", freshSure: "Clear this proforma and start a new one?", open: (n) => (n === 1 ? "1 item is not finished and is not on the paper." : `${n} items are not finished and are not on the paper.`), empty: "Write at least one item with its price.", kept: "Kept on this phone only, not in the books.",
    paper: "PROFORMA", to: "To", from: "From", date: "Date", validUntil: "Valid until", net: "Before VAT", vatLine: "VAT 15%", all: "Total (birr)", not: "This is a price offer, not a receipt.", signed: "Name, signature and stamp", share: "Share as text",
  },
  am: {
    title: "ፕሮፎርማ", intro: "ድርጅት ከመግዛቱ በፊት የሚጠይቀው የዋጋ ማቅረቢያ። ይሙሉት፣ ከዚያ ያትሙ ወይም እንደ PDF ያስቀምጡ።", number: "ቁጥር", customer: "ለ (የድርጅቱ ወይም የሰውየው ስም)", about: "ስለ", aboutHint: "ለምሳሌ ቀኖቹ ወይም ዝግጅቱ", items: "ዝርዝር", item: "ምን", line: (n) => `ዝርዝር ${n}`, qty: "ብዛት", price: "የአንዱ ዋጋ", total: "ድምር", add: "ሌላ ጨምር", remove: (n) => `ዝርዝር ${n} አስወግድ`, known: "ከዋጋ ዝርዝርዎ", noPrice: "በዚህ ስም ዋጋ የለም። እንደ ራስዎ ዝርዝር ይጨምሩት።", morePrices: (n) => `ሌሎች ${n} አሉ። ስሙን የበለጠ ይጻፉ።`,
    vat: "ተ.እ.ታ. 15%", none: "አይጠቀስ", added: "በላዩ ይጨመር", included: "በዋጋው ውስጥ አለ", valid: "የሚጸናው ለ", days: (n) => `${n} ቀናት`, tin: "የእርስዎ TIN", note: "ሁኔታዎች", noteHint: "ለምሳሌ እንዴት እንደሚከፈል ወይም ምን እንደሚያካትት", language: "የወረቀቱ ቋንቋ", print: "አትም ወይም እንደ PDF አስቀምጥ", fresh: "አዲስ ጀምር", freshSure: "ይህን ፕሮፎርማ አጥፍተው አዲስ ይጀምሩ?", open: (n) => `${n} ዝርዝር አልተሟላም፤ በወረቀቱ ላይ የለም።`, empty: "ቢያንስ አንድ ዝርዝር ከዋጋው ጋር ይጻፉ።", kept: "በዚህ ስልክ ላይ ብቻ ይቀመጣል፤ በመዝገብ ውስጥ አይገባም።",
    paper: "ፕሮፎርማ", to: "ለ", from: "ከ", date: "ቀን", validUntil: "የሚጸናው እስከ", net: "ከተ.እ.ታ. በፊት", vatLine: "ተ.እ.ታ. 15%", all: "ጠቅላላ ድምር (ብር)", not: "ይህ የዋጋ ማቅረቢያ ነው፤ ደረሰኝ አይደለም።", signed: "ስም፣ ፊርማ እና ማህተም", share: "እንደ ጽሑፍ አጋራ",
  },
  om: {
    title: "Proformaa", intro: "Dhiyeessii gatii waajjirri tokko bitachuu dura gaafatu. Guuti, sana booda maxxansi ykn akka PDF olkaa'i.", number: "Lakkoofsa", customer: "Kan (maqaa waajjiraa ykn namaa)", about: "Waa'ee", aboutHint: "Fakkeenyaaf guyyoota ykn sagantaa", items: "Tarree", item: "Maal", line: (n) => `Tarree ${n}`, qty: "Baay'ina", price: "Gatii tokkoo", total: "Ida'ama", add: "Kan biraa dabali", remove: (n) => `Tarree ${n} haqi`, known: "Gatii keessan irraa", noPrice: "Gatiin maqaa kanaan hin jiru. Akka tarree ofii keessaniitti dabalaa.", morePrices: (n) => `Kan biraa ${n} jiru. Maqaa isaa dabalaa barreessaa.`,
    vat: "TQG 15%", none: "Hin caqasin", added: "Irratti dabali", included: "Gatii keessa jira", valid: "Kan hojjetu", days: (n) => `Guyyaa ${n}`, tin: "TIN keessan", note: "Haalota", noteHint: "Fakkeenyaaf akkamitti akka kaffalamu ykn maal akka of keessaa qabu", language: "Afaan waraqichaa", print: "Maxxansi ykn akka PDF olkaa'i", fresh: "Haaraa jalqabi", freshSure: "Proformaa kana haqxee haaraa jalqabdaa?", open: (n) => `Tarreen ${n} hin xumuramne; waraqaa irra hin jiru.`, empty: "Yoo xiqqaate tarree tokko gatii isaa waliin barreessi.", kept: "Bilbila kana irra qofa jira; galmee herregaa hin seenu.",
    paper: "PROFORMAA", to: "Kan", from: "Irraa", date: "Guyyaa", validUntil: "Hanga", net: "TQG dura", vatLine: "TQG 15%", all: "Ida'ama waliigalaa (birrii)", not: "Kun dhiyeessii gatii ti; nagahee miti.", signed: "Maqaa, mallattoo fi chaappaa", share: "Akka barreeffamaatti qoodi",
  },
};
export const proformaStrings = (lang: string): Words => WORDS[lang as EthLang] ?? WORDS.en;

/** 6 stays 6, 2.5 stays 2.5: a quantity is not money. */
export const quantityText = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(n);

/** The same offer as a text for Telegram or an SMS. */
export function proformaText(p: Proforma, business: string, day: string, until: string): string {
  const w = proformaStrings(p.lang);
  const { lines } = countedLines(p.lines);
  const sums = proformaTotals(lines, p.vat);
  return [
    `${business} · ${w.paper} ${p.number}`,
    p.customer.trim() ? `${w.to}: ${p.customer.trim()}` : null,
    p.about.trim() || null,
    `${w.date}: ${formatEthDay(day, p.lang, false)}`,
    "",
    ...lines.map((l) => `• ${l.name}: ${quantityText(l.qty)} × ${shareAmount(l.price)} = ${shareAmount(l.total)}`),
    "",
    ...(p.vat === "none" ? [] : [`${w.net}: ${shareAmount(sums.net)}`, `${w.vatLine}: ${shareAmount(sums.vat)}`]),
    `${w.all}: ${shareAmount(sums.total)}`,
    `${w.validUntil}: ${formatEthDay(until, p.lang, false)}`,
    p.note.trim() || null,
    w.not,
  ]
    .filter((l) => l !== null)
    .join("\n");
}
