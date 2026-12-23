import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ReceiptPreview, type ReceiptLine } from "@/components/galmee/receipt-preview";
import { PrintButton } from "@/components/transport/print-button";
import type { Locale } from "@/i18n/config";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { tripSettlement } from "@/lib/trip-settlement";
import { listTripCosts } from "@/server/dal/costs";
import { getSession } from "@/server/dal/session";
import { getDeparture, listDepartureParcels } from "@/server/dal/transport";

/**
 * The driver's settlement slip for one trip on the 58 mm printer: tickets sold at the office and
 * on the bus (by how they were paid), parcels carried, and the on-board cash the crew hands over,
 * with lines for the driver's and the cashier's signatures. Reprint any time; it shows the trip as
 * it stands.
 */
export default async function SettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [found, parcels, t, tMethods, { tenant }, locale, costs, tCosts] = await Promise.all([
    getDeparture(id),
    listDepartureParcels(id),
    getTranslations("settlement"),
    getTranslations("methods"),
    getSession(),
    getLocale() as Promise<Locale>,
    listTripCosts(id),
    getTranslations("costs"),
  ]);
  if (!found) notFound();
  const { departure: d, tickets } = found;
  const s = tripSettlement(tickets, parcels, costs ?? []);
  const birr = (n: number) => formatBirr(n, locale);
  const method = (m: string) => (tMethods.has(m) ? tMethods(m) : m);

  const lines: ReceiptLine[] = [
    { name: `${d.origin} → ${d.destination}`, qty: "", amount: "" },
    { name: t("departs", { time: addisTime(d.departsAt) }), qty: "", amount: "" },
    { name: t("bus", { bus: d.vehicle }), qty: "", amount: "" },
    { name: t("driver", { driver: d.driver ?? "—" }), qty: "", amount: "" },
    { name: t("office"), qty: `×${s.office.count}`, amount: birr(s.office.total) },
    { name: t("onboard"), qty: `×${s.onboard.count}`, amount: birr(s.onboard.total) },
    ...s.onboard.byMethod.map((m) => ({ name: `  ${method(m.method)}`, qty: `×${m.count}`, amount: birr(m.total) })),
    { name: t("parcels"), qty: `×${s.parcels.count}`, amount: birr(s.parcels.total) },
    ...(s.paidOnBoard.length ? [{ name: t("paidOnBoard"), qty: "", amount: "" }] : []),
    ...s.paidOnBoard.map((c) => ({ name: `  ${tCosts(`kinds.${c.kind}`)}`, qty: `×${c.count}`, amount: `− ${birr(c.total)}` })),
  ];

  return (
    <div className="grid max-w-md gap-4">
      <div className="grid gap-0">
        <ReceiptPreview
          className="mx-0 print:border-0 print:p-0"
          tenantName={tenant.name}
          title={t("title")}
          dateLabel={formatEthiopianDate(d.departsAt, locale)}
          lines={lines}
          totals={[
            { label: t("tripTotal"), amount: birr(s.total) },
            { label: t("cashToHandOver"), amount: birr(s.cashToHandOver) },
            ...(s.owedToCrew > 0 ? [{ label: t("owedToCrew"), amount: birr(s.owedToCrew) }] : []),
          ]}
          footer={t(s.paidOnBoard.length ? "footerCosts" : "footer")}
        />
        <div className="mx-0 grid w-[58mm] max-w-full gap-6 border border-t-0 bg-white px-3 pt-2 pb-4 text-[0.8125rem] text-black print:border-0 print:px-0">
          <p className="border-b border-black pb-1">{t("driverSigns")}</p>
          <p className="border-b border-black pb-1">{t("cashierSigns")}</p>
        </div>
      </div>
      <PrintButton label={t("print")} />
      <Link href={`/departures/${d.id}`} className="flex h-12 items-center justify-center text-sm text-primary print:hidden">
        {t("back")}
      </Link>
    </div>
  );
}
