import { locales, type Locale } from "@/i18n/config";

export const PAPER_LANG_COOKIE = "galmee_paper_lang";
export const LANG_NAMES: Record<Locale, string> = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" };

/** Kept for a year on this phone: chosen once, not for every customer. */
export const paperLangCookie = (lang: Locale) => `${PAPER_LANG_COOKIE}=${locales.includes(lang) ? lang : "am"}; path=/; max-age=31536000; samesite=lax`;
