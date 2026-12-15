import { describe, expect, it } from "vitest";
import { voidReview } from "./void-review";

describe("voidReview", () => {
  it("counts sold and voided per seller, highest void share first, flags over 5%", () => {
    const t = (soldBy: string | null, voided: boolean, fare = 250) => ({ soldBy, voided, fare });
    const rows = voidReview([
      ...Array.from({ length: 19 }, () => t("a", false)),
      t("a", true),
      ...Array.from({ length: 8 }, () => t("b", false)),
      t("b", true, 300),
      t("b", true, 300),
      t(null, false),
    ]);
    expect(rows).toEqual([
      { sellerId: "b", sold: 10, voided: 2, voidedAmount: 600, pct: 20, flagged: true },
      { sellerId: "a", sold: 20, voided: 1, voidedAmount: 250, pct: 5, flagged: false },
      { sellerId: null, sold: 1, voided: 0, voidedAmount: 0, pct: 0, flagged: false },
    ]);
  });
});
