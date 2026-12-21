/**
 * Screen theme: light (the default), dark, or follow the phone. The choice lives in a cookie so the server
 * paints the right colours on the first byte (no flash, no inline script under the CSP). globals.css holds the
 * dark tokens twice: under `[data-theme="dark"]`, and under `[data-theme="system"]` inside
 * `@media (prefers-color-scheme: dark)`; the contrast test checks both copies are the same.
 * Strings live here in am/om/en so the component needs no message files.
 */
import { mixOklab, parseHex, toHex } from "./contrast";
import type { EthLang } from "./eth-calendar";

export const THEME_COOKIE = "galmee-theme";
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

/** Anything that is not a known choice (no cookie, an old or edited value) is the light theme. */
export function parseTheme(value: string | null | undefined): Theme {
  return (THEMES as readonly string[]).includes(value ?? "") ? (value as Theme) : "light";
}

export const THEME_COOKIE_OPTIONS = {
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax" as const,
  httpOnly: true,
};

export type ThemeStrings = { label: string; light: string; dark: string; system: string; systemHint: string };

const STRINGS: Record<EthLang, ThemeStrings> = {
  en: { label: "Screen", light: "Light", dark: "Dark", system: "Phone", systemHint: "Follows the phone's setting" },
  am: { label: "ስክሪን", light: "ብሩህ", dark: "ጨለማ", system: "እንደ ስልኩ", systemHint: "የስልኩን ምርጫ ይከተላል" },
  om: { label: "Iskiriinii", light: "Ifaa", dark: "Dukkana", system: "Akka bilbilaa", systemHint: "Filannoo bilbilaa hordofa" },
};

export function themeStrings(lang: string): ThemeStrings {
  return STRINGS[lang as EthLang] ?? STRINGS.en;
}

type ThemeColor = string | { media: string; color: string }[];

/**
 * The phone's address-bar colour, matching the header (`bg-primary`): the trade colour in light, and in dark the
 * lifted primary from globals.css (`color-mix(in oklab, var(--trade) 45%, #ffffff)`). "Phone" gives both with
 * media queries so the browser picks. `trade` is the app's `--trade` hex.
 */
export function themeColorFor(theme: Theme, trade: string): ThemeColor {
  const rgb = parseHex(trade);
  if (!rgb) throw new Error(`trade colour must be a hex value, got "${trade}"`);
  const light = toHex(rgb);
  const dark = toHex(mixOklab(rgb, [1, 1, 1], 0.45));
  if (theme === "light") return light;
  if (theme === "dark") return dark;
  return [
    { media: "(prefers-color-scheme: light)", color: light },
    { media: "(prefers-color-scheme: dark)", color: dark },
  ];
}
