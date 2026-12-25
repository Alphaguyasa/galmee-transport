/** What an end-of-day screen says about entries that still wait on this phone. */
type Strings = { waiting: (count: number) => string; why: string };

const STRINGS: Record<"am" | "om" | "en", Strings> = {
  en: {
    waiting: (n) => (n === 1 ? "1 entry on this phone is not sent yet and is not counted here." : `${n} entries on this phone are not sent yet and are not counted here.`),
    why: "Connect to the internet before you close the day. What is sent tomorrow is counted tomorrow.",
  },
  am: {
    waiting: (n) => `በዚህ ስልክ ላይ ገና ያልተላከ ${n} መዝገብ አለ፤ እዚህ አልተቆጠረም።`,
    why: "ቀኑን ከመዝጋትዎ በፊት ኢንተርኔት ያገናኙ። ነገ የሚላክ ነገ ላይ ይቆጠራል።",
  },
  om: {
    waiting: (n) => `Bilbila kana irra galmeen ${n} ammaaf hin ergamne, asitti hin lakkaa'amne.`,
    why: "Guyyaa osoo hin cufin interneetii walitti qabsiisaa. Kan bor ergamu bor lakkaa'ama.",
  },
};

export function unsentDayStrings(lang: string): Strings {
  return lang === "am" || lang === "om" ? STRINGS[lang] : STRINGS.en;
}
