import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeChoice } from "@/components/galmee/theme-choice";
import { themes, toHex, token } from "./contrast";
import { parseTheme, themeColorFor, THEMES, themeStrings } from "./theme";

describe("parseTheme", () => {
  it("keeps the three known choices", () => {
    for (const t of THEMES) expect(parseTheme(t)).toBe(t);
  });
  it("falls back to light for no cookie or anything else", () => {
    for (const v of [undefined, null, "", "Dark", "blue", "dark;", " system"]) expect(parseTheme(v)).toBe("light");
  });
});

describe("themeStrings", () => {
  it("has every label in am, om and en, and English for an unknown language", () => {
    for (const lang of ["am", "om", "en"]) {
      const s = themeStrings(lang);
      for (const v of Object.values(s)) expect(v.trim().length).toBeGreaterThan(0);
    }
    expect(themeStrings("fr")).toEqual(themeStrings("en"));
  });
});

describe("ThemeChoice", () => {
  it("presses only the current choice and names the group", () => {
    const html = renderToStaticMarkup(createElement(ThemeChoice, { value: "dark", lang: "om", onChange: async () => {} }));
    expect(html).toContain('aria-label="Iskiriinii"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>.*?Dukkana/);
    expect(html.match(/<button/g)).toHaveLength(3);
  });
});

describe("themeColorFor", () => {
  const css = readFileSync(fileURLToPath(new URL("../../app/globals.css", import.meta.url)), "utf8");
  const { light, dark } = themes(css);
  const trade = light.trade;
  it("matches the header colour (primary) of each theme in globals.css", () => {
    expect(themeColorFor("light", trade)).toBe(toHex(token(light, "primary")));
    expect(themeColorFor("dark", trade)).toBe(toHex(token(dark, "primary")));
  });
  it("gives both colours with media queries when following the phone", () => {
    expect(themeColorFor("system", trade)).toEqual([
      { media: "(prefers-color-scheme: light)", color: themeColorFor("light", trade) },
      { media: "(prefers-color-scheme: dark)", color: themeColorFor("dark", trade) },
    ]);
  });
  it("refuses a trade colour that is not a hex value", () => {
    expect(() => themeColorFor("dark", "var(--x)")).toThrow("hex");
  });
});
