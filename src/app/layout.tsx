import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { ethiopic, latin } from "./fonts";
import "./globals.css";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE, themeColorFor } from "@/lib/galmee/theme";
import { NewDay } from "@/components/galmee/new-day";
import { NotSent } from "@/components/galmee/not-sent";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return {
    title: t("name"),
    description: t("tagline"),
    applicationName: t("name"),
    appleWebApp: { capable: true, title: t("name"), statusBarStyle: "default" },
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  };
}

/** The app's --trade colour (globals.css): the address bar follows the header in the chosen theme. */
const TRADE = "#1b3a78";

export async function generateViewport(): Promise<Viewport> {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return { themeColor: themeColorFor(theme, TRADE), width: "device-width", initialScale: 1 };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [locale, store] = await Promise.all([getLocale(), cookies()]);
  const theme = parseTheme(store.get(THEME_COOKIE)?.value);
  return (
    <html lang={locale} data-theme={theme} className={`${latin.variable} ${ethiopic.variable}`}>
      <body className="min-h-dvh">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <ServiceWorkerRegister />
        <NewDay />
        <NotSent lang={locale} />
      </body>
    </html>
  );
}
