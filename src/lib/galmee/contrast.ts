/**
 * Colour contrast for the Galmee design tokens (WCAG 2.1 1.4.3 / 1.4.11).
 *
 * Reads the token blocks of an app's globals.css (`:root` and the dark
 * `[data-theme="dark"]` block), resolves `var()` and
 * `color-mix(in oklab, A p%, B)` the way the browser does, and gives the
 * contrast ratio of any two tokens. Every app sets its own `--trade`, so each
 * app checks its own file.
 */

export type Rgb = [number, number, number]; // 0..1 sRGB
export type TokenMap = Record<string, string>;

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function parseHex(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
}

export function toHex(rgb: Rgb): string {
  return `#${rgb.map((c) => Math.round(clamp01(c) * 255).toString(16).padStart(2, "0")).join("")}`;
}

function rgbToOklab([r, g, b]: Rgb): Rgb {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => clamp01(toGamma(c))) as Rgb;
}

/** `color-mix(in oklab, a p%, b)`: p of a, the rest of b. */
export function mixOklab(a: Rgb, b: Rgb, p: number): Rgb {
  const A = rgbToOklab(a);
  const B = rgbToOklab(b);
  return oklabToRgb(A.map((v, i) => v * p + B[i] * (1 - p)) as Rgb);
}

/** A colour at `alpha` over a solid background (what `bg-owed/10` paints). */
export function over(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  return fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as Rgb;
}

export function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Custom properties declared in the first block that starts with `selector {`. */
export function tokenBlock(css: string, selector: string): TokenMap {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const start = clean.indexOf(`${selector} {`);
  if (start < 0) return {};
  const body = clean.slice(clean.indexOf("{", start) + 1, clean.indexOf("}", start));
  const out: TokenMap = {};
  for (const m of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

/** Light tokens, and dark = light overridden by the dark block. */
export function themes(css: string): { light: TokenMap; dark: TokenMap } {
  const light = tokenBlock(css, ":root");
  return { light, dark: { ...light, ...tokenBlock(css, '[data-theme="dark"]') } };
}

/** Resolve a token (or a literal value) to sRGB; throws on anything it cannot read. */
export function resolve(tokens: TokenMap, value: string, depth = 0): Rgb {
  if (depth > 20) throw new Error(`token loop at ${value}`);
  const v = value.trim();
  const hex = parseHex(v);
  if (hex) return hex;
  const ref = /^var\(--([\w-]+)\)$/.exec(v);
  if (ref) {
    const next = tokens[ref[1]];
    if (next === undefined) throw new Error(`unknown token --${ref[1]}`);
    return resolve(tokens, next, depth + 1);
  }
  const mix = /^color-mix\(in oklab,\s*(.+?)\s+([\d.]+)%\s*,\s*(.+)\)$/.exec(v);
  if (mix) return mixOklab(resolve(tokens, mix[1], depth + 1), resolve(tokens, mix[3], depth + 1), Number(mix[2]) / 100);
  throw new Error(`cannot read colour "${v}"`);
}

export const token = (tokens: TokenMap, name: string) => resolve(tokens, `var(--${name})`);
