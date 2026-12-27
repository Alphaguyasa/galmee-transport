import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ReceiptQr } from "@/components/galmee/receipt-qr";
import { ReceiptPreview, type ReceiptLine } from "@/components/galmee/receipt-preview";
import { MessageShare } from "@/components/transport/message-share";
import { PaperLang } from "@/components/transport/paper-lang";
import { PrintButton } from "@/components/transport/print-button";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { saidTime } from "@/lib/galmee/phone-messages";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { parseSeats } from "@/lib/seats";
import { ticketLink } from "@/lib/ticket-link";
import { spacedCode } from "@/lib/ticket-check";
import { getSession } from "@/server/dal/session";
import { getBotName } from "@/server/dal/telegram";
import { getDeparture } from "@/server/dal/transport";

/**
 * The passenger's paper ticket on the 58 mm printer: route, departure day and time, bus, seat,
 * fare and how it was paid. Several seats of one sale (`?seat=4,5,6`) print one after the other. Reprint any time from
 * the departure's ticket list.
 */
export default async function TicketReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ seat?: string }> }) {
  const [{ id }, { seat }] = await Promise.all([params, searchParams]);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const seats = parseSeats(seat);
  if (seats.length === 0) notFound();
  const locale = await getPaperLocale();
  // `t` and `tText` are what the passenger reads, `tScreen` and `tShare` what the seller reads.
  const [found, t, tMethods, { tenant }, tText, tScreen, tShare, bot] = await Promise.all([
    getDeparture(id),
    getTranslations({ locale, namespace: "ticket" }),
    getTranslations({ locale, namespace: "methods" }),
    getSession(),
    getTranslations({ locale, namespace: "share" }),
    getTranslations("ticket"),
    getTranslations("share"),
    getBotName(),
  ]);
  if (!found) notFound();
  const { departure: d, tickets } = found;
  const chosen = tickets.filter((x) => seats.includes(x.seat)).sort((a, b) => a.seat - b.seat);
  if (chosen.length === 0) notFound();
  const [ticket] = chosen;

  const time = saidTime(addisTime(d.departsAt), locale);
  /** The code for the bus door first; below it, apart, the one that opens the ticket on the passenger's own Telegram. */
  const codesOf = (ticket: (typeof chosen)[number]) => {
    const link = ticketLink(bot, ticket.id);
    if (!ticket.code && !link) return undefined;
    return (
      <>
        {ticket.code ? (
          <div className="mt-3 grid justify-items-center gap-1 text-center">
            <ReceiptQr value={ticket.code} size={112} label={t("codeLabel", { code: spacedCode(ticket.code) })} />
            <p className="num text-base font-bold tracking-widest">{spacedCode(ticket.code)}</p>
            <p>{t("codeHint")}</p>
          </div>
        ) : null}
        {link ? (
          <div className="mt-3 grid justify-items-center gap-1 border-t border-dashed border-black pt-3 text-center" data-testid="ticket-telegram">
            <ReceiptQr value={link} size={112} label={t("telegramLabel")} />
            <p>{t("telegramHint")}</p>
          </div>
        ) : null}
      </>
    );
  };
  const linesOf = (ticket: (typeof chosen)[number]): ReceiptLine[] => [
    { name: `${d.origin} → ${d.destination}`, qty: "", amount: "" },
    { name: t("departs", { time }), qty: "", amount: "" },
    { name: t("bus", { bus: d.vehicle }), qty: "", amount: "" },
    { name: t("seat", { seat: ticket.seat }), qty: "", amount: "" },
    ...(ticket.name || ticket.phone ? [{ name: [ticket.name, ticket.phone].filter(Boolean).join(" · "), qty: "", amount: "" }] : []),
  ];

  return (
    <div className="grid max-w-md gap-4">
      <PaperLang lang={locale} />
      {/* One slip per passenger: the printer cuts after each. */}
      {chosen.map((ticket) => (
      <ReceiptPreview
        key={ticket.id}
        className="mx-0 break-after-page last-of-type:break-after-auto"
        tenantName={tenant.name}
        title={t("title")}
        dateLabel={formatEthiopianDate(d.departsAt, locale)}
        lines={linesOf(ticket)}
        totals={[{ label: t("paid", { method: tMethods(ticket.method) }), amount: formatBirr(ticket.fare, locale) }]}
        extra={codesOf(ticket)}
        footer={t("footer")}
      />
      ))}
      <PrintButton label={chosen.length > 1 ? tScreen("printMany", { count: chosen.length }) : tScreen("print")} />
      <section aria-labelledby="ticket-share-title" className="grid gap-2 border-t border-border pt-4 print:hidden">
        <h2 id="ticket-share-title" className="text-base font-semibold">
          {tShare("ticketTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{tShare("hint")}</p>
        <MessageShare
          phone={ticket.phone}
          text={tText(chosen.length > 1 ? "ticketTextMany" : ticket.code ? "ticketTextCode" : "ticketText", {
            code: ticket.code ? spacedCode(ticket.code) : "",
            seats: chosen.map((x) => `${t("seat", { seat: x.seat })}${x.code ? `: ${spacedCode(x.code)}` : ""}`).join("\n"),
            office: tenant.name,
            from: d.origin,
            to: d.destination,
            date: formatEthiopianDate(d.departsAt, locale),
            time,
            bus: d.vehicle,
            seat: ticket.seat,
            fare: formatBirr(chosen.reduce((sum, x) => sum + Math.round(x.fare * 100), 0) / 100, locale),
          })}
        />
      </section>
      <Link href={`/departures/${d.id}`} className="flex h-12 items-center justify-center text-sm text-primary print:hidden">
        {tScreen("back")}
      </Link>
    </div>
  );
}
