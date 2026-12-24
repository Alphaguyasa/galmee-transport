import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, UsersRound } from "lucide-react";
import { z } from "zod";
import { EmptyState } from "@/components/galmee/empty-state";
import { PhoneMessages } from "@/components/galmee/phone-messages";
import { PaperLang } from "@/components/transport/paper-lang";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { saidTime } from "@/lib/galmee/phone-messages";
import { getPaperLocale } from "@/lib/paper-locale";
import { minutesLate, onePerPhone, SITUATIONS, situationOf } from "@/lib/tell-passengers";
import { cn } from "@/lib/utils";
import { getSession } from "@/server/dal/session";
import { getDeparture } from "@/server/dal/transport";

/** The bus is late, boarding, or not going: every passenger gets a message from the office phone, one tap each. */
export default async function TellPassengersPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ what?: string }> }) {
  const [{ id }, { what }] = await Promise.all([params, searchParams]);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const paperLocale = await getPaperLocale();
  const [found, { tenant, userId }, t, tSale, locale, tText] = await Promise.all([getDeparture(id), getSession(), getTranslations("tell"), getTranslations("sale"), getLocale() as Promise<Locale>, getTranslations({ locale: paperLocale, namespace: "tell" })]);
  if (!found) notFound();
  const { departure: d, tickets } = found;
  const situation = situationOf(what);
  const late = minutesLate(situation);
  const planned = addisTime(d.departsAt);
  const time = late === null ? planned : addisTime(new Date(Date.parse(d.departsAt) + late * 60_000).toISOString());
  const text = tText(`text.${late === null ? situation : "late"}`, {
    office: tenant.name,
    from: d.origin,
    to: d.destination,
    date: formatEthiopianDate(d.departsAt, paperLocale, { withEra: false }),
    planned: saidTime(planned, paperLocale),
    time: saidTime(time, paperLocale),
    bus: d.vehicle,
  });
  const rows = onePerPhone(tickets).map((p) => {
    const seats = tSale("seatLabel", { seat: p.seats.join(", ") });
    return { key: `tell:${id}:${situation}:${p.phone ?? `seat${p.seats[0]}`}`, name: p.name ?? seats, detail: [p.name ? seats : null, p.phone].filter(Boolean).join(" · "), phone: p.phone, text };
  });

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href={`/departures/${id}`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary">
          <ChevronLeft className="size-4" aria-hidden />
          <span className="num">
            {d.origin} → {d.destination}, {planned}
          </span>
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      </div>
      <nav aria-label={t("what")} className="flex flex-wrap gap-2">
        {SITUATIONS.map((s) => (
          <Link
            key={s}
            href={`/departures/${id}/tell?what=${s}`}
            replace
            prefetch={false}
            aria-current={s === situation ? "true" : undefined}
            className={cn(buttonVariants({ variant: s === situation ? "default" : "outline" }), "h-auto min-h-11 whitespace-normal", s !== situation && "bg-card")}
          >
            {minutesLate(s) === null ? t(`choice.${s}`) : t("choice.late", { minutes: minutesLate(s)! })}
          </Link>
        ))}
      </nav>
      {rows.length > 0 ? <PaperLang lang={paperLocale} /> : null}
      {rows.length === 0 ? <EmptyState icon={UsersRound} message={tSale("noTickets")} /> : <PhoneMessages groups={[{ title: t("passengers"), rows }]} scope={`transport:${tenant.id}:${userId}`} today={addisToday()} lang={locale} />}
    </div>
  );
}
