import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrast, mixOklab, over, parseHex, resolve, themes, toHex, token, tokenBlock, type Rgb, type TokenMap } from "./contrast";

const hex = (h: string) => parseHex(h) as Rgb;

describe("contrast maths", () => {
  it("matches the WCAG reference values", () => {
    expect(contrast(hex("#000000"), hex("#ffffff"))).toBeCloseTo(21, 5);
    expect(contrast(hex("#777777"), hex("#ffffff"))).toBeCloseTo(4.48, 2);
    expect(contrast(hex("#ffffff"), hex("#ffffff"))).toBe(1);
  });
  it("mixes in oklab like the browser (half black, half white is #636363)", () => {
    expect(toHex(mixOklab(hex("#000000"), hex("#ffffff"), 0.5))).toBe("#636363");
    expect(toHex(mixOklab(hex("#0b5d4b"), hex("#ffffff"), 1))).toBe("#0b5d4b");
    expect(toHex(over(hex("#000000"), 0.1, hex("#ffffff")))).toBe("#e6e6e6");
  });
  it("resolves var() chains and color-mix, and refuses what it cannot read", () => {
    const t: TokenMap = { a: "#fff", b: "var(--a)", c: "color-mix(in oklab, var(--b) 100%, #000)" };
    expect(toHex(resolve(t, "var(--c)"))).toBe("#ffffff");
    expect(() => resolve(t, "var(--nope)")).toThrow("unknown token --nope");
    expect(() => resolve(t, "oklch(0.5 0.1 120)")).toThrow("cannot read colour");
  });
});

/**
 * The app's own tokens (each app sets its own --trade). Text pairs need 4.5:1
 * (WCAG 1.4.3); field borders and the focus ring need 3:1 against the
 * surfaces they sit on (1.4.11). Tinted badges are the tone at 10 % over the
 * surface, as `bg-owed/10` paints them.
 */
const css = readFileSync(fileURLToPath(new URL("../../app/globals.css", import.meta.url)), "utf8");
const SURFACES = ["background", "card", "muted"];
const TEXT = ["foreground", "muted-foreground", "money-in", "owed", "warn", "sync", "primary"];
const TONES = ["money-in", "owed", "warn", "sync"];

function failures(t: TokenMap): string[] {
  const out: string[] = [];
  const need = (label: string, ratio: number, min: number) => {
    if (ratio < min) out.push(`${label} ${ratio.toFixed(2)} < ${min}`);
  };
  for (const s of SURFACES) for (const f of TEXT) need(`${f} on ${s}`, contrast(token(t, f), token(t, s)), 4.5);
  for (const [f, b] of [
    ["primary-foreground", "primary"],
    ["destructive-foreground", "destructive"],
    ["accent-foreground", "accent"],
    ["secondary-foreground", "secondary"],
    ["card-foreground", "card"],
  ])
    need(`${f} on ${b}`, contrast(token(t, f), token(t, b)), 4.5);
  for (const s of ["background", "card"])
    for (const tone of TONES) need(`${tone} on ${tone}/10 over ${s}`, contrast(token(t, tone), over(token(t, tone), 0.1, token(t, s))), 4.5);
  for (const s of ["background", "card"]) {
    need(`input border on ${s}`, contrast(token(t, "input"), token(t, s)), 3);
    need(`focus ring on ${s}`, contrast(token(t, "ring"), token(t, s)), 3);
  }
  return out;
}

describe("design tokens in globals.css", () => {
  const { light, dark } = themes(css);
  it("sets a trade colour", () => {
    expect(light.trade).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it("light theme: every text and control pair meets WCAG AA", () => {
    expect(failures(light)).toEqual([]);
  });
  it("dark theme: every text and control pair meets WCAG AA", () => {
    expect(failures(dark)).toEqual([]);
  });
  it('"follow the phone" uses exactly the dark tokens', () => {
    const system = tokenBlock(css, '[data-theme="system"]');
    expect(Object.keys(system).length).toBeGreaterThan(10);
    expect(system).toEqual(tokenBlock(css, '[data-theme="dark"]'));
  });
  it("the dark variant covers both the dark choice and the phone's dark setting", () => {
    expect(css).toMatch(/@custom-variant dark \{\s*&:is\(\[data-theme="dark"\] \*\)/);
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\) \{\s*&:is\(\[data-theme="system"\] \*\)/);
  });
});
