"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { THEME_COOKIE, THEME_COOKIE_OPTIONS, THEMES, type Theme } from "./theme";

/** Save the screen theme for this browser. Unknown values are ignored. */
export async function setTheme(theme: Theme) {
  if (!(THEMES as readonly string[]).includes(theme)) return;
  (await cookies()).set(THEME_COOKIE, theme, { ...THEME_COOKIE_OPTIONS, secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
}
