import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeChoice } from "@/components/galmee/theme-choice";
import { parseTheme, THEMES, themeStrings } from "./theme";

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
