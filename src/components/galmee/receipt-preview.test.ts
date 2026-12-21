import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReceiptPreview } from "./receipt-preview";

const base = {
  tenantName: "Abebe Pharmacy",
  title: "Receipt",
  dateLabel: "12 Tahsas 2019",
  lines: [{ name: "Paracetamol 500 mg", qty: "2", amount: "60.00" }],
  totals: [
    { label: "Paid", amount: "100.00" },
    { label: "Total", amount: "60.00" },
  ],
};
const render = (extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(ReceiptPreview, { ...base, ...extra }));

describe("ReceiptPreview", () => {
  it("prints on 58 mm paper unless told otherwise", () => {
    const html = render();
    expect(html).toContain("receipt-58");
    expect(html).toContain('data-width="58"');
    expect(html).not.toContain("receipt-80");
    expect(html).toContain("receipt-paper");
  });

  it("switches to the 80 mm print rules", () => {
    const html = render({ paper: 80 });
    expect(html).toContain("receipt-80");
    expect(html).toContain('data-width="80"');
    expect(html).not.toContain("receipt-58");
  });

  it("prints detail lines under the header and an extra block before the footer", () => {
    const html = render({
      details: ["No. 42", "Customer: Almaz"],
      extra: createElement("p", null, "Signature: ________"),
      footer: "Thank you",
    });
    expect(html.indexOf("No. 42")).toBeGreaterThan(html.indexOf("12 Tahsas 2019"));
    expect(html.indexOf("No. 42")).toBeLessThan(html.indexOf("Paracetamol"));
    expect(html.indexOf("Signature")).toBeGreaterThan(html.indexOf("60.00"));
    expect(html.indexOf("Signature")).toBeLessThan(html.indexOf("Thank you"));
  });

  it("leaves out the optional blocks when not given and sets the last total in bold", () => {
    const html = render();
    expect(html).not.toContain("Signature");
    expect(html.match(/<hr/g)).toHaveLength(3);
    expect(html).toMatch(/<tr class="font-bold"><td[^>]*>Total<\/td>/);
  });
});
