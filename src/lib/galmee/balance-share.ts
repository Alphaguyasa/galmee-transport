/**
 * A short balance statement a business can send from the phone's share menu (Telegram, WhatsApp, SMS) to someone
 * who owes it: the balance and the latest entries, Ethiopian dates, in am/om/en. Nothing is sent by the app; the
 * person picks the chat. Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
import { formatEthDay, type EthLang } from "./eth-calendar";

export const SHARE_ROWS = 5;

export type ShareEntry = { at: string; kind: "debt" | "paid" | "opening"; amount: number };

type Words = { owe: (a: string) => string; none: string; latest: string; debt: string; paid: string; opening: string; birr: (a: string) => string; thanks: string };

const WORDS: Record<EthLang, Words> = {
  am: { owe: (a) => `ያለብዎት ዱቤ፦ ${a} ብር`, none: "ምንም ዱቤ የለብዎትም።", latest: "የመጨረሻ እንቅስቃሴዎች፦", debt: "ዱቤ", paid: "ክፍያ", opening: "የቆየ ዱቤ", birr: (a) => `${a} ብር`, thanks: "እናመሰግናለን።" },
  om: { owe: (a) => `Liqiin keessan amma: birrii ${a}`, none: "Liqiin isin irra hin jiru.", latest: "Sochii dhumaa:", debt: "Liqii", paid: "Kaffaltii", opening: "Liqii duraa", birr: (a) => `birrii ${a}`, thanks: "Galatoomaa." },
  en: { owe: (a) => `Your balance with us: ${a} birr`, none: "You owe nothing.", latest: "Latest entries:", debt: "Credit", paid: "Paid", opening: "Opening balance", birr: (a) => `${a} birr`, thanks: "Thank you." },
};

/** 1234.5 -> "1,234.50" */
export function shareAmount(n: number): string {
  const [whole, cents] = (Math.round(n * 100) / 100).toFixed(2).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

export function balanceShareText(input: { lang: string; business: string; name: string; balance: number; entries: ShareEntry[] }): string {
  const lang = (input.lang in WORDS ? input.lang : "en") as EthLang;
  const w = WORDS[lang];
  const head = `${input.business.trim()} → ${input.name.trim()}`;
  if (!(input.balance > 0)) return [head, w.none, w.thanks].join("\n");
  const latest = [...input.entries]
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, SHARE_ROWS)
    .map((e) => `• ${formatEthDay(e.at.slice(0, 10), lang, false)} · ${w[e.kind]} ${w.birr(shareAmount(e.amount))}`);
  return [head, w.owe(shareAmount(input.balance)), ...(latest.length ? ["", w.latest, ...latest] : []), "", w.thanks].join("\n");
}

const BUTTON: Record<EthLang, { share: string; copied: string; failed: string }> = {
  en: { share: "Share statement", copied: "Copied. Paste it into Telegram, WhatsApp or an SMS.", failed: "Could not share or copy on this phone." },
  am: { share: "መግለጫውን አጋራ", copied: "ተቀድቷል። በቴሌግራም፣ በዋትስአፕ ወይም በኤስኤምኤስ ይለጥፉት።", failed: "በዚህ ስልክ ማጋራት ወይም መቅዳት አልተቻለም።" },
  om: { share: "Ibsa qooduu", copied: "Garagalfameera. Telegram, WhatsApp ykn SMS keessa maxxansi.", failed: "Bilbila kana irratti qooduun ykn garagalchuun hin danda'amne." },
};

export function shareButtonStrings(lang: string) {
  return BUTTON[lang as EthLang] ?? BUTTON.en;
}
