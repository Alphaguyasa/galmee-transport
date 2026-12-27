/** What an end-of-day screen says about entries that still wait on this phone. */
type Strings = { waiting: (count: number) => string; why: string };

const STRINGS: Record<"am" | "om" | "en", Strings> = {
  en: {
    waiting: (n) => (n === 1 ? "1 entry on this phone is not sent yet and is not counted here." : `${n} entries on this phone are not sent yet and are not counted here.`),
    why: "Connect to the internet before you close the day, so that this money is in it.",
  },
  am: {
    waiting: (n) => `በዚህ ስልክ ላይ ገና ያልተላከ ${n} መዝገብ አለ፤ እዚህ አልተቆጠረም።`,
    why: "ይህ ገንዘብ እንዲካተት ቀኑን ከመዝጋትዎ በፊት ኢንተርኔት ያገናኙ።",
  },
  om: {
    waiting: (n) => `Bilbila kana irra galmeen ${n} ammaaf hin ergamne, asitti hin lakkaa'amne.`,
    why: "Maallaqni kun akka keessatti lakkaa'amuuf, guyyaa osoo hin cufin interneetii walitti qabsiisaa.",
  },
};

export function unsentDayStrings(lang: string): Strings {
  return lang === "am" || lang === "om" ? STRINGS[lang] : STRINGS.en;
}
