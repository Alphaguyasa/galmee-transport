import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A read that failed must never look like "there is nothing": an empty bill, no allergies, nothing owed. Every read in the
 * data layer looks at `error`; where an empty answer really is fine (a name beside a figure), the line says so with
 * `read-ok:` and the reason. Copied unchanged between the Galmee apps.
 */
const DAL = join(process.cwd(), "src/server/dal");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.ts$/.test(f) && !/\.test\.ts$/.test(f) ? [join(dir, f)] : []));
}

export function uncheckedReads(source: string): number[] {
  const lines = source.split("\n");
  const fine = (i: number) => /read-ok:/.test(lines[i]) || (i > 0 && /read-ok:/.test(lines[i - 1]));
  // `for (const r of [board, lessons]) if (r.error) throw r.error;` looks at all of them.
  const together = new Set([...source.matchAll(/for \(const (\w+) of \[([^\]]*)\]\) if \(\1\.error\)/g)].flatMap((m) => m[2].split(",").map((n) => n.trim())));
  return lines.flatMap((line, i) => {
    if (fine(i)) return [];
    // `const { data } = await ...` never sees the error, nor does `const [{ data: rooms }, ...] = await ...`.
    const blind = /(?:const|let)\s+\[?\s*\{\s*data(?:\s*:\s*\w+)?\s*\}\s*(?:=\s*await|,)/.test(line) || /,\s*\{\s*data(?:\s*:\s*\w+)?\s*\}\s*(?:,|\])/.test(line);
    const defaulted = [...line.matchAll(/\b(\w+)\??\.data\s*\?\?/g)].some(([, name]) => !together.has(name) && !new RegExp(`\\b${name}\\??\\.error\\b`).test(source));
    return blind || defaulted ? [i + 1] : [];
  });
}

describe("reads in the data layer", () => {
  it("knows a read that hides its error", () => {
    expect(uncheckedReads("const { data } = await x;")).toEqual([1]);
    expect(uncheckedReads("const [{ data: a }, { data: b, error }] = await y;")).toEqual([1]);
    expect(uncheckedReads("const r = await x;\nreturn r.data ?? [];")).toEqual([2]);
    expect(uncheckedReads("const { data, error } = await x;\nif (r.error) throw r.error;\nreturn r.data ?? [];")).toEqual([]);
    expect(uncheckedReads("for (const r of [a, b]) if (r.error) throw r.error;\nreturn [a.data ?? [], b.data ?? []];")).toEqual([]);
    expect(uncheckedReads("// read-ok: only a name\nconst { data } = await x;")).toEqual([]);
  });
  it("all look at the error", () => {
    const found = files(DAL).flatMap((f) => uncheckedReads(readFileSync(f, "utf8")).map((n) => `${f.slice(DAL.length + 1)}:${n}`));
    expect(found).toEqual([]);
  });
});
