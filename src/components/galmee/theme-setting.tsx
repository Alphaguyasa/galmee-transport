import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { parseTheme, THEME_COOKIE } from "@/lib/galmee/theme";
import { setTheme } from "@/lib/galmee/theme-action";
import { ThemeChoice } from "./theme-choice";

/** The theme choice wired to this browser's cookie and the kit's server action: drop it anywhere on a server page. */
export async function ThemeSetting({ className }: { className?: string }) {
  const [locale, store] = await Promise.all([getLocale(), cookies()]);
  return <ThemeChoice value={parseTheme(store.get(THEME_COOKIE)?.value)} lang={locale} onChange={setTheme} className={className} />;
}
