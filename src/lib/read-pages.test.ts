import { describe, expect, it } from "vitest";
import { chunks, PAGE_ROWS, readByIds, readPages } from "./read-pages";

/** An API that never answers more than 1000 rows, like the real one. */
function api(total: number) {
  const calls: [number, number][] = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + PAGE_ROWS, total);
    return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null };
  };
  return { page, calls };
}

describe("readPages", () => {
  it("reads past the first 1000 rows, each row once and in order", async () => {
    const { page, calls } = api(2345);
    const { rows, capped } = await readPages(page, 20_000);
    expect(rows).toEqual(Array.from({ length: 2345 }, (_, i) => i));
    expect(capped).toBe(false);
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it("one short page needs one request", async () => {
    const { page, calls } = api(12);
    expect((await readPages(page, 5000)).rows).toHaveLength(12);
    expect(calls).toHaveLength(1);
  });
  it("says capped only when rows were really left out", async () => {
    expect(await readPages(api(2000).page, 2000)).toMatchObject({ capped: false });
    const more = await readPages(api(2001).page, 2000);
    expect(more.capped).toBe(true);
    expect(more.rows).toHaveLength(2000);
  });
  it("throws when a page fails, never a silent half answer", async () => {
    await expect(readPages(async () => ({ data: null, error: { message: "down" } }), 10)).rejects.toThrow("down");
  });
});

describe("chunks", () => {
  it("splits without losing any", () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([])).toEqual([]);
  });
});

describe("readByIds", () => {
  it("asks for at most 100 ids at a time and keeps every row", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id${i}`);
    const asked: number[] = [];
    const rows = await readByIds(ids, async (some, from) => {
      asked.push(some.length);
      return { data: from === 0 ? some : [], error: null };
    });
    expect(asked).toEqual([100, 100, 50]);
    expect(rows).toEqual(ids);
  });
});
