import { describe, expect, it } from "vitest";
import { sellerTotals, type SoldLine } from "./seller-totals";

const many = (sellerId: string, n: number, method: string, amount = 100, kind: SoldLine["kind"] = "ticket"): SoldLine[] => Array.from({ length: n }, () => ({ sellerId, kind, amount, method }));

describe("sellerTotals", () => {
  it("adds up per seller, the biggest first", () => {
    const [a, b] = sellerTotals([...many("b", 1, "cash", 0.1), ...many("b", 1, "cash", 0.2), ...many("a", 2, "cash", 250), ...many("a", 1, "telebirr", 500, "parcel")]);
    expect(a).toEqual({ sellerId: "a", tickets: 2, parcels: 1, total: 1000, cash: 500, other: 500, otherPct: 50, flagged: false });
    expect(b).toMatchObject({ sellerId: "b", total: 0.3, otherPct: 0 });
  });
  it("flags a share far above the others, with enough sales", () => {
    const others = [...many("x", 90, "cash"), ...many("x", 10, "telebirr")];
    const flag = (own: SoldLine[]) => sellerTotals([...others, ...own]).find((r) => r.sellerId === "s")?.flagged;
    expect(flag([...many("s", 14, "cash"), ...many("s", 6, "telebirr")])).toBe(true);
    expect(flag([...many("s", 15, "cash"), ...many("s", 5, "telebirr")])).toBe(false);
    expect(flag([...many("s", 5, "cash"), ...many("s", 5, "telebirr")])).toBe(false);
  });
  it("has nobody to compare a single seller with", () => {
    expect(sellerTotals(many("s", 50, "telebirr"))[0].flagged).toBe(false);
    expect(sellerTotals([])).toEqual([]);
  });
});
