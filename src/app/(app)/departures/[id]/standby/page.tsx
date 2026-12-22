import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ReceiptPreview } from "@/components/galmee/receipt-preview";
import { PrintButton } from "@/components/transport/print-button";
import type { Locale } from "@/i18n/config";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { getSession } from "@/server/dal/session";
import { listWaiting } from "@/server/dal/standby";
import { getDeparture } from "@/server/dal/transport";

/** The paper for a paid standby place: its number in the line, and that the money comes back without a seat. */
export default async function StandbySlipPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ place?: string }> }) {
  const [{ id }, { place }] = await Promise.all([params, searchParams]);
  const number = z.coerce.number().int().min(1).max(99).safeParse(place);
  if (!z.string().uuid().safeParse(id).success || !number.success) notFound();
  const [found, waiting, t, tTicket, tMethods, { tenant }, locale] = await Promise.all([
    getDeparture(id), listWaiting(id), getTranslations("standby"), getTranslations("ticket"), getTranslations("methods"), getSession(), getLocale() as Promise<Locale>,
  ]);
  const w = waiting.find((x) => x.number === number.data);
  if (!found || !w) notFound();
  const d = found.departure;

  return (
    <div className="grid max-w-md gap-4">
      <ReceiptPreview
        className="mx-0 print:border-0 print:p-0"
        tenantName={tenant.name}
        title={t("slipTitle", { number: w.number })}
        dateLabel={formatEthiopianDate(d.departsAt, locale)}
        lines={[
          { name: `${d.origin} → ${d.destination}`, qty: "", amount: "" },
          { name: tTicket("departs", { time: addisTime(d.departsAt) }), qty: "", amount: "" },
          { name: tTicket("bus", { bus: d.vehicle }), qty: "", amount: "" },
          ...(w.name || w.phone ? [{ name: [w.name, w.phone].filter(Boolean).join(" · "), qty: "", amount: "" }] : []),
        ]}
        totals={[{ label: tTicket("paid", { method: tMethods(w.method) }), amount: formatBirr(w.fare, locale) }]}
        footer={t("slipFooter")}
      />
      <PrintButton label={t("print")} />
      <Link href={`/departures/${id}`} className="flex h-12 items-center justify-center text-sm text-primary print:hidden">
        {tTicket("back")}
      </Link>
    </div>
  );
}
