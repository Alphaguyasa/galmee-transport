import { describe, expect, it } from "vitest";
import { balanceShareText, SHARE_ROWS, shareAmount, shareButtonStrings, type ShareEntry } from "./balance-share";

// Made-up business, person and figures.
const entries: ShareEntry[] = [
  { at: "2026-12-01T09:00:00Z", kind: "opening", amount: 5000 },
  { at: "2026-12-10T09:00:00Z", kind: "debt", amount: 2400 },
  { at: "2026-12-15T09:00:00Z", kind: "paid", amount: 1000 },
];

describe("balanceShareText", () => {
  it("English: balance, newest entries first, thanks", () => {
    expect(balanceShareText({ lang: "en", business: "Sample Pharmacy", name: "Abebe", balance: 6400, entries })).toBe(
      [
        "Sample Pharmacy → Abebe",
        "Your balance with us: 6,400.00 birr",
        "",
        "Latest entries:",
        "• Tahsas 6, 2019 · Paid 1,000.00 birr",
        "• Tahsas 1, 2019 · Credit 2,400.00 birr",
        "• Hidar 22, 2019 · Opening balance 5,000.00 birr",
        "",
        "Thank you.",
      ].join("\n"),
    );
  });
  it("Amharic and Afaan Oromo", () => {
    expect(balanceShareText({ lang: "am", business: "B", name: "N", balance: 6400, entries })).toContain("ያለብዎት ዱቤ፦ 6,400.00 ብር");
    expect(balanceShareText({ lang: "om", business: "B", name: "N", balance: 6400, entries })).toContain("Liqii duraa birrii 5,000.00");
  });
  it("keeps only the latest entries; settled says nothing is owed; unknown language falls back to English", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ at: `2026-11-0${i + 1}`, kind: "debt" as const, amount: i + 1 }));
    expect(balanceShareText({ lang: "en", business: "B", name: "S", balance: 45, entries: many }).split("\n").filter((l) => l.startsWith("• "))).toHaveLength(SHARE_ROWS);
    expect(balanceShareText({ lang: "fr", business: "B", name: "S", balance: 0, entries })).toBe("B → S\nYou owe nothing.\nThank you.");
  });
  it("amounts and button strings", () => {
    expect(shareAmount(1234567.5)).toBe("1,234,567.50");
    expect(shareButtonStrings("om").share).toBe("Ibsa qooduu");
  });
});
