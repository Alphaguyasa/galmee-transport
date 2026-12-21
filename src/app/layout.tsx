import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { ethiopic, latin } from "./fonts";
import "./globals.css";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "@/lib/galmee/theme";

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

export const viewport: Viewport = {
  themeColor: "#1b3a78",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [locale, store] = await Promise.all([getLocale(), cookies()]);
  const theme = parseTheme(store.get(THEME_COOKIE)?.value);
  return (
    <html lang={locale} data-theme={theme} className={`${latin.variable} ${ethiopic.variable}`}>
      <body className="min-h-dvh">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
