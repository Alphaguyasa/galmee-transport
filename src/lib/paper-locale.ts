import "server-only";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { isLocale, type Locale } from "@/i18n/config";
import { PAPER_LANG_COOKIE } from "@/lib/paper-lang";

/** The language of what a passenger or customer gets (ticket, waybill, hire paper, messages); the screen's own until one is chosen. */
export async function getPaperLocale(): Promise<Locale> {
  const chosen = (await cookies()).get(PAPER_LANG_COOKIE)?.value;
  return isLocale(chosen) ? chosen : ((await getLocale()) as Locale);
}
