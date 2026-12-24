import { describe, expect, it } from "vitest";
import { countedLines, currentProforma, findPrices, newProforma, nextProforma, proformaNumber, proformaStrings, proformaText, proformaTotals, readProforma, VAT_WAYS } from "./proforma";

const line = (name: string, qty: string, price: string) => ({ name, qty, price });

describe("proforma", () => {
  it("counts finished lines and says how many are not", () => {
    const r = countedLines([line("Double room, 3 nights", "6", "1,250.50"), line("Hall", "", "900"), line("", "1", ""), line("Lunch", "2,5", "100"), line(" ", "1", "5")]);
    expect(r.lines).toEqual([{ name: "Double room, 3 nights", qty: 6, price: 1250.5, total: 7503 }, { name: "Lunch", qty: 2.5, price: 100, total: 250 }]);
    expect(r.open).toBe(2);
  });

  it("adds VAT, takes it out of the price, or leaves it", () => {
    const lines = countedLines([line("a", "3", "33.33")]).lines;
    expect(proformaTotals(lines, "none")).toEqual({ net: 99.99, vat: 0, total: 99.99 });
    expect(proformaTotals(lines, "added")).toEqual({ net: 99.99, vat: 15, total: 114.99 });
    expect(proformaTotals(lines, "included")).toEqual({ net: 86.95, vat: 13.04, total: 99.99 });
    for (const way of VAT_WAYS) for (let c = 1; c < 400; c += 7) {
      const t = proformaTotals([{ name: "x", qty: 1, price: c / 100, total: c / 100 }], way);
      expect(Math.round((t.net + t.vat) * 100)).toBe(Math.round(t.total * 100));
    }
  });

  it("finds a price by any part of its names, the ones that begin with it first", () => {
    const prices = [{ name: "Syrup Paracetamol", price: 60 }, { name: "ፓራሲታሞል 500mg", price: 25, find: "Paracetamol 500mg PCM-1" }, { name: "Paracetamol 100mg", price: 10 }, { name: "Amoxicillin", price: 90 }];
    expect(findPrices(prices, " PARA ").found.map((p) => p.price)).toEqual([10, 60, 25]);
    expect(findPrices(prices, "500 para").found.map((p) => p.price)).toEqual([25]);
    expect(findPrices(prices, "ፓራ").found.map((p) => p.price)).toEqual([25]);
    expect(findPrices(prices, "para", 2)).toMatchObject({ found: [{ price: 10 }, { price: 60 }], more: 1 });
    expect(findPrices(prices, "  ")).toEqual({ found: [], more: 0 });
    expect(findPrices(prices, "xyz").found).toEqual([]);
  });

  it("reads back what it kept and nothing else", () => {
    const p = { ...newProforma({ number: "P-190414-1", lang: "om" }), customer: "Office", vat: "added" as const };
    expect(readProforma(JSON.stringify(p))).toEqual(p);
    for (const bad of [null, "", "{", "[]", "null", '{"lines":1}', '{"number":"x","lines":"y"}']) expect(readProforma(bad)).toBeNull();
    expect(readProforma('{"number":"x","lines":[{"name":5}],"vat":"all","validDays":3,"lang":"fr"}')).toMatchObject({ lines: [{ name: "", qty: "", price: "" }], vat: "none", validDays: 15, lang: "en" });
  });

  it("goes on with the kept one, or starts from the page's items", () => {
    const kept = newProforma({ number: "P-190414-1", lang: "am" });
    const rooms = newProforma({ source: "rooms:1", number: "P-190414-1", lang: "en", lines: [line("Room", "1", "900")] });
    expect(currentProforma(kept, newProforma({ number: "P-190414-1", lang: "en" }))).toBe(kept);
    expect(currentProforma(kept, rooms)).toBe(rooms);
    expect(currentProforma({ ...rooms, customer: "Office" }, rooms).customer).toBe("Office");
  });

  it("numbers the next one of the day and carries the business's own words over", () => {
    const last = { ...newProforma({ source: "x", number: "P-190414-9", lang: "am", tin: "0012", note: "Half first", vat: "added" }), customer: "Office" };
    expect(nextProforma(last, "2026-12-23")).toMatchObject({ source: "", number: "P-190414-10", customer: "", tin: "0012", note: "Half first", vat: "added", lang: "am" });
    expect(nextProforma(last, "2026-12-24").number).toBe("P-190415-1");
    expect(nextProforma({ ...last, number: "OUR/7" }, "2026-12-24").number).toBe("P-190415-1");
  });

  it("writes the offer as text", () => {
    const p = { ...newProforma({ number: proformaNumber({ year: 2019, month: 4, day: 14 }, 2), lang: "en" }), customer: "Water Bureau", vat: "included" as const, lines: [line("Hall", "2", "1150"), line("", "", "")], note: "Half in advance" };
    expect(proformaText(p, "Selam Hotel", "2026-12-23", "2027-01-07").split("\n")).toEqual([
      "Selam Hotel · PROFORMA P-190414-2", "To: Water Bureau", "Date: Tahsas 14, 2019", "", "• Hall: 2 × 1,150.00 = 2,300.00", "", "Before VAT: 2,000.00", "VAT 15%: 300.00", "Total (birr): 2,300.00", "Valid until: Tahsas 29, 2019", "Half in advance", "This is a price offer, not a receipt.",
    ]);
    for (const lang of ["am", "om"] as const) expect(proformaText({ ...p, lang }, "S", "2026-12-23", "2027-01-07")).toContain(proformaStrings(lang).not);
  });
});
