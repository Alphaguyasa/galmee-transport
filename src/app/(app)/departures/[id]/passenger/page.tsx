import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { fixTicketAction } from "@/actions/corrections";
import { ActionForm } from "@/components/transport/action-form";
import { CorrectionLog } from "@/components/transport/correction-log";
import { Roll } from "@/components/transport/roll";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { listCorrections } from "@/server/dal/corrections";
import { getSession } from "@/server/dal/session";
import { getDeparture } from "@/server/dal/transport";

const uuid = z.string().uuid();

/** A name or phone typed wrong at the sale: put right on the same ticket, with what stood there before. */
export default async function PassengerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ticket?: string }> }) {
  const [{ id }, { ticket: rawTicket }] = await Promise.all([params, searchParams]);
  if (!uuid.safeParse(id).success || !uuid.safeParse(rawTicket).success) notFound();
  const [found, corrections, { profile }, t, tSale, locale] = await Promise.all([
    getDeparture(id), listCorrections("ticket", [rawTicket!]), getSession(), getTranslations("correct"), getTranslations("sale"), getLocale() as Promise<Locale>,
  ]);
  const ticket = found?.tickets.find((x) => x.id === rawTicket);
  if (!found || !ticket || corrections === null) notFound();
  const { departure: d } = found;
  const may = profile.role !== "staff" || d.status === "scheduled" || d.status === "boarding";

  return (
    <div className="grid gap-4 md:max-w-md">
      <Link href={`/departures/${d.id}`} className="inline-flex min-h-11 items-center justify-self-start text-sm text-primary underline underline-offset-4">
        {t("back")}
      </Link>
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Roll origin={d.origin} destination={d.destination} />
      <p className="num">
        <span className="font-semibold">{tSale("seatLabel", { seat: ticket.seat })}</span> · {formatEthiopianDate(addisDay(new Date(d.departsAt)), locale, { withEra: false })}, {addisTime(d.departsAt)}
      </p>
      {may ? (
        <ActionForm key={`${ticket.name}${ticket.phone}`} action={fixTicketAction} submitLabel={t("save")} doneLabel={t("saved")} className="grid gap-3 rounded-md border bg-card p-4">
          <input type="hidden" name="ticket" value={ticket.id} />
          <div className="grid gap-2">
            <Label htmlFor="phone">{tSale("phone")}</Label>
            <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="off" defaultValue={ticket.phone ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="name">{tSale("name")}</Label>
            <Input id="name" name="name" minLength={2} maxLength={120} autoComplete="off" defaultValue={ticket.name ?? ""} />
          </div>
        </ActionForm>
      ) : (
        <p className="rounded-md bg-band p-3 text-sm">{t("managerOnly")}</p>
      )}
      <Link href={`/departures/${d.id}/ticket?seat=${ticket.seat}`} className="inline-flex min-h-11 items-center justify-self-start text-primary underline underline-offset-4">
        {t("again")}
      </Link>
      <CorrectionLog corrections={corrections} />
    </div>
  );
}
