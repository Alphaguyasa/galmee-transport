import Link from "next/link";
import { Ban, CircleCheck, Printer } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ListSheet } from "@/components/galmee/list-row";
import { StatusBadge } from "@/components/galmee/status-badge";
import { TicketScan } from "@/components/transport/ticket-scan";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addDays, addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { spacedCode } from "@/lib/ticket-check";
import { splitFound } from "@/lib/ticket-search";
import { findTickets, type FoundTicketDTO } from "@/server/dal/transport";

const queryParam = z.string().trim().max(40);
/** How far back a trip can be and still be looked for. */
const DAYS_BACK = 30;

/** Find a ticket at the window, for a passenger who lost the paper or does not remember the bus: by code, phone or name. */
export default async function FindTicketPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const query = queryParam.safeParse((await searchParams).q ?? "").data ?? "";
  const [t, tTicket, tMethods, tStatus, tCheck, locale, found] = await Promise.all([
    getTranslations("findTicket"), getTranslations("ticket"), getTranslations("methods"), getTranslations("departureStatus"), getTranslations("check"), getLocale() as Promise<Locale>,
    query ? findTickets(query, addDays(addisToday(), -DAYS_BACK)) : null,
  ]);
  const { ahead, gone } = splitFound(found?.tickets ?? []);

  const row = (x: FoundTicketDTO) => (
    <li key={x.id} className="grid gap-2 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link href={`/departures/${x.departureId}`} prefetch={false} className="grid min-w-0 gap-0.5 underline-offset-4 hover:underline">
          <span className="font-semibold break-words">{x.origin} → {x.destination}</span>
          <span className="num font-semibold">{formatEthiopianDate(x.departsAt, locale, { withEra: false })}, {addisTime(x.departsAt)}</span>
        </Link>
        {x.voidedAt ? (
          <StatusBadge tone="urgent" icon={Ban}>{t("voided")}</StatusBadge>
        ) : x.checkedAt ? (
          <StatusBadge tone="ok" icon={CircleCheck}>{tCheck("checkedAt", { time: addisTime(x.checkedAt) })}</StatusBadge>
        ) : (
          <span className="text-sm font-semibold">{tStatus(x.status)}</span>
        )}
      </div>
      <p className="num text-sm">{[tTicket("seat", { seat: x.seat }), x.bus, formatBirr(x.fare, locale), tMethods(x.method), x.code ? spacedCode(x.code).replace(" ", "\u00a0") : null].filter(Boolean).join(" · ")}</p>
      {x.name || x.phone ? <p className="num text-sm break-words text-muted-foreground">{[x.name, x.phone].filter(Boolean).join(" · ")}</p> : null}
      {x.voidedAt ? (
        <p className="text-sm break-words">{t("voidedWhy", { date: formatEthiopianDate(x.voidedAt, locale, { withEra: false }), reason: x.voidReason ?? "" })}</p>
      ) : (
        <Link href={`/departures/${x.departureId}/ticket?seat=${x.seat}`} prefetch={false} className={buttonVariants({ variant: "outline", className: "justify-self-start" })}>
          <Printer aria-hidden />
          {t("again")}
        </Link>
      )}
    </li>
  );

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint", { days: DAYS_BACK })}</p>
      </div>
      <form action="/tickets" className="flex items-end gap-2">
        <div className="grid min-w-0 flex-1 gap-2">
          <Label htmlFor="q">{t("search")}</Label>
          <Input id="q" name="q" defaultValue={query} autoComplete="off" />
        </div>
        <Button type="submit" size="lg">{t("searchAction")}</Button>
      </form>
      <TicketScan />
      {query && found === null ? <p role="status" className="rounded-md border bg-card p-4">{t("tooShort")}</p> : null}
      {found && found.tickets.length === 0 ? <p role="status" className="rounded-md border bg-card p-4">{t("none")}</p> : null}
      {([["ahead", ahead], ["gone", gone]] as const).map(([key, list]) =>
        list.length > 0 ? (
          <section key={key} aria-labelledby={`found-${key}`} className="grid gap-2">
            <h2 id={`found-${key}`} className="text-lg font-bold">{t(key, { count: list.length })}</h2>
            <ListSheet>{list.map(row)}</ListSheet>
          </section>
        ) : null,
      )}
      {found?.more ? <p className="text-sm text-muted-foreground">{t("more", { count: found.tickets.length })}</p> : null}
    </div>
  );
}
