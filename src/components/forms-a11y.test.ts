// @vitest-environment jsdom
/**
 * Accessibility check for the transport form parts: the shared day and select fields and the ticket sale form, rendered the
 * way their pages render them, in all three languages, through axe-core's WCAG
 * 2.1 A/AA rules (labels, names, ids, roles). Colour contrast is checked on
 * the tokens by src/lib/galmee/contrast.test.ts.
 */
import { createElement, type FC, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import om from "../../messages/om.json";
import { axeViolations } from "@/lib/galmee/a11y-check";
import { DateField, SelectField } from "./transport/fields";
import { SaleForm } from "./transport/sale-form";

// Forms post to server actions and use the app router; the check only renders them.
vi.mock("@/actions/transport", () => ({ sellTicketAction: async () => undefined, voidTicketAction: async () => undefined, setDepartureStatusAction: async () => undefined, scheduleDepartureAction: async () => undefined, copyDeparturesAction: async () => undefined, addRouteAction: async () => undefined, addVehicleAction: async () => undefined, addDriverAction: async () => undefined, registerParcelAction: async () => undefined, setParcelStatusAction: async () => undefined, recordHandoverAction: async () => undefined, reverseHandoverAction: async () => undefined, importSetupAction: async () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => "/" }));

const MESSAGES = { en, am, om } as const;
const LANGS = ["en", "am", "om"] as const;
const Intl = NextIntlClientProvider as unknown as FC<{ locale: string; messages: object; timeZone: string; children?: ReactNode }>;

const cases: [string, () => ReactElement][] = [
  ["DateField", () => createElement(DateField, { name: "day", label: "Day", defaultValue: "2026-12-21" })],
  ["SelectField", () => createElement(SelectField, { name: "kind", label: "Kind", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] })],
  ["SaleForm", () => createElement(SaleForm, { departure: "d1", seats: 12, taken: [3, 4], canOnboard: true, fare: 80 })],
];

const render = (el: ReactElement, lang: (typeof LANGS)[number]) =>
  renderToStaticMarkup(createElement(Intl, { locale: lang, messages: MESSAGES[lang], timeZone: "Africa/Addis_Ababa" }, el));

describe("transport forms pass axe (WCAG 2.1 A/AA, contrast checked on the tokens)", () => {
  for (const [name, el] of cases) {
    it(name, async () => {
      for (const lang of LANGS) {
        const html = render(el(), lang);
        expect(html, `${name} (${lang}) renders a field`).toMatch(/<(input|select|textarea)\b/);
        expect(await axeViolations(html, lang), `${name} (${lang})`).toEqual([]);
      }
    });
  }
});
