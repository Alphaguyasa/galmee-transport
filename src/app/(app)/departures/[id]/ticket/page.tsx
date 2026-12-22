import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ReceiptQr } from "@/components/galmee/receipt-qr";
import { ReceiptPreview, type ReceiptLine } from "@/components/galmee/receipt-preview";
import { MessageShare } from "@/components/transport/message-share";
import { PrintButton } from "@/components/transport/print-button";
import type { Locale } from "@/i18n/config";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { spacedCode } from "@/lib/ticket-check";
import { getSession } from "@/server/dal/session";
import { getDeparture } from "@/server/dal/transport";

const seatParam = z.coerce.number().int().min(1).max(80);

/**
 * The passenger's paper ticket on the 58 mm printer: route, departure day and time, bus, seat,
 * fare and how it was paid. Reprint any time from the departure's ticket list.
 */
export default async function TicketReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ seat?: string }> }) {
  const [{ id }, { seat }] = await Promise.all([params, searchParams]);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const seatNo = seatParam.safeParse(seat);
  if (!seatNo.success) notFound();
  const [found, t, tMethods, { tenant }, locale, tShare] = await Promise.all([
    getDeparture(id),
    getTranslations("ticket"),
    getTranslations("methods"),
    getSession(),
    getLocale() as Promise<Locale>,
    getTranslations("share"),
  ]);
  if (!found) notFound();
  const { departure: d, tickets } = found;
  const ticket = tickets.find((x) => x.seat === seatNo.data);
  if (!ticket) notFound();

  const lines: ReceiptLine[] = [
    { name: `${d.origin} → ${d.destination}`, qty: "", amount: "" },
    { name: t("departs", { time: addisTime(d.departsAt) }), qty: "", amount: "" },
    { name: t("bus", { bus: d.vehicle }), qty: "", amount: "" },
    { name: t("seat", { seat: ticket.seat }), qty: "", amount: "" },
    ...(ticket.name || ticket.phone ? [{ name: [ticket.name, ticket.phone].filter(Boolean).join(" · "), qty: "", amount: "" }] : []),
  ];

  return (
    <div className="grid max-w-md gap-4">
      <ReceiptPreview
        className="mx-0 print:border-0 print:p-0"
        tenantName={tenant.name}
        title={t("title")}
        dateLabel={formatEthiopianDate(d.departsAt, locale)}
        lines={lines}
        totals={[{ label: t("paid", { method: tMethods(ticket.method) }), amount: formatBirr(ticket.fare, locale) }]}
        extra={
          ticket.code ? (
            <div className="mt-3 grid justify-items-center gap-1 text-center">
              <ReceiptQr value={ticket.code} size={112} label={t("codeLabel", { code: spacedCode(ticket.code) })} />
              <p className="num text-base font-bold tracking-widest">{spacedCode(ticket.code)}</p>
              <p>{t("codeHint")}</p>
            </div>
          ) : undefined
        }
        footer={t("footer")}
      />
      <PrintButton label={t("print")} />
      <section aria-labelledby="ticket-share-title" className="grid gap-2 border-t border-border pt-4 print:hidden">
        <h2 id="ticket-share-title" className="text-base font-semibold">
          {tShare("ticketTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{tShare("hint")}</p>
        <MessageShare
          phone={ticket.phone}
          text={tShare(ticket.code ? "ticketTextCode" : "ticketText", {
            code: ticket.code ? spacedCode(ticket.code) : "",
            office: tenant.name,
            from: d.origin,
            to: d.destination,
            date: formatEthiopianDate(d.departsAt, locale),
            time: addisTime(d.departsAt),
            bus: d.vehicle,
            seat: ticket.seat,
            fare: formatBirr(ticket.fare, locale),
          })}
        />
      </section>
      <Link href={`/departures/${d.id}`} className="flex h-12 items-center justify-center text-sm text-primary print:hidden">
        {t("back")}
      </Link>
    </div>
  );
}
