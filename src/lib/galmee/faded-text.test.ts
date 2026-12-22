import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Kit components must not fade readable content with `opacity-*`: a row at 60–80 % opacity
 * drops muted text and coloured badges under 4.5:1 (found on the staff list's inactive rows).
 * Set such rows apart with `bg-muted/50` or a dashed border instead. Allowed: state variants
 * (`disabled:opacity-50`, `has-disabled:…`) and elements marked `aria-hidden` (decorative
 * arrows), which contrast rules do not cover.
 */
const DIR = fileURLToPath(new URL("../../components/galmee/", import.meta.url));
const BARE_OPACITY = /(?:^|[\s"'`])opacity-(\d+)(?=[\s"'`])/;

export function fadedLines(source: string): number[] {
  const lines = source.split("\n");
  const found: number[] = [];
  lines.forEach((line, i) => {
    const m = BARE_OPACITY.exec(line);
    if (!m || Number(m[1]) >= 100) return;
    const near = lines.slice(Math.max(0, i - 2), i + 3).join("\n");
    if (/aria-hidden/.test(near)) return;
    found.push(i + 1);
  });
  return found;
}

describe("no faded text in kit components", () => {
  it("catches a faded row and lets state variants and hidden icons through", () => {
    expect(fadedLines(`<li className={active ? "" : "opacity-70"}>`)).toEqual([1]);
    expect(fadedLines(`<dl className={cn("grid", !ok && "opacity-80")}>`)).toEqual([1]);
    expect(fadedLines(`<Button className="disabled:opacity-50" />`)).toEqual([]);
    expect(fadedLines(`<label className="has-disabled:opacity-70" />`)).toEqual([]);
    expect(fadedLines(`<span aria-hidden className={cn(nav, "opacity-40")} />`)).toEqual([]);
    expect(fadedLines(`<p className="opacity-100" />`)).toEqual([]);
  });

  it("finds none in src/components/galmee", () => {
    const offenders = readdirSync(DIR)
      .filter((f) => f.endsWith(".tsx"))
      .flatMap((f) => fadedLines(readFileSync(DIR + f, "utf8")).map((n) => `${f}:${n}`));
    expect(offenders).toEqual([]);
  });
});
