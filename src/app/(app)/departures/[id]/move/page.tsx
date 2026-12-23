import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { moveTicketAction } from "@/actions/changes";
import { ActionForm } from "@/components/transport/action-form";
import { SelectField } from "@/components/transport/fields";
import { Roll } from "@/components/transport/roll";
import type { Locale } from "@/i18n/config";
import { addDays, addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { moveTargets } from "@/lib/move-targets";
import { listChanges } from "@/server/dal/changes";
import { getSession } from "@/server/dal/session";
import { getDeparture, listBoard } from "@/server/dal/transport";

const uuid = z.string().uuid();
/** Today and this many days after it are offered. */
const DAYS_AHEAD = 7;

/** One passenger to another seat or a later bus: the ticket, its code and the money stay the same. */
export default async function MoveTicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ticket?: string; to?: string }> }) {
  const [{ id }, { ticket: rawTicket, to: rawTo }] = await Promise.all([params, searchParams]);
  if (!uuid.safeParse(id).success || !uuid.safeParse(rawTicket).success) notFound();
  const [found, changes, { profile }, t, tSale, locale] = await Promise.all([
    getDeparture(id), listChanges(id), getSession(), getTranslations("moveTicket"), getTranslations("sale"), getLocale() as Promise<Locale>,
  ]);
  const ticket = found?.tickets.find((x) => x.id === rawTicket);
  if (!found || !ticket || changes === null) notFound();
  const { departure: d } = found;
  const left = d.status !== "scheduled" && d.status !== "boarding";
  if (ticket.checkedAt || ticket.channel === "onboard" || (left && profile.role === "staff")) redirect(`/departures/${id}`);

  const today = addisToday();
  const boards = await Promise.all(Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => listBoard(addDays(today, i))));
  const targets = moveTargets(boards.flat(), { departureId: d.id, routeId: d.routeId, fare: ticket.fare });
  const target = uuid.safeParse(rawTo).success ? targets.find((x) => x.id === rawTo) : undefined;
  const there = target ? (target.id === d.id ? found : await getDeparture(target.id)) : null;
  const taken = new Set(there?.tickets.map((x) => x.seat) ?? []);
  const free = target ? Array.from({ length: target.seats }, (_, i) => i + 1).filter((s) => !taken.has(s)) : [];
  const label = (x: { departsAt: string }) => `${formatEthiopianDate(addisDay(new Date(x.departsAt)), locale, { withEra: false })}, ${addisTime(x.departsAt)}`;

  return (
    <div className="grid gap-4 md:max-w-md">
      <Link href={`/departures/${d.id}`} className="inline-flex min-h-11 items-center justify-self-start text-sm text-primary underline underline-offset-4">
        {t("back")}
      </Link>
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Roll origin={d.origin} destination={d.destination} />
      <p className="num">
        <span className="font-semibold">{tSale("seatLabel", { seat: ticket.seat })}</span> · {label(d)}
        {ticket.name || ticket.phone ? <span className="block text-sm text-muted-foreground">{[ticket.name, ticket.phone].filter(Boolean).join(" · ")}</span> : null}
      </p>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>

      {target && free.length > 0 ? (
        <ActionForm action={moveTicketAction} submitLabel={t("submit")} className="grid gap-3 rounded-md border bg-card p-4">
          <input type="hidden" name="ticket" value={ticket.id} />
          <input type="hidden" name="to" value={target.id} />
          <p className="num font-semibold">
            {label(target)} · {target.vehicle}
          </p>
          <SelectField
            name="seat"
            label={t("seat")}
            defaultValue={String(free.includes(ticket.seat) ? ticket.seat : free[0])}
            options={free.map((s) => ({ value: String(s), label: tSale("seatLabel", { seat: s }) }))}
          />
        </ActionForm>
      ) : null}

      <section className="grid gap-2" aria-labelledby="to-title">
        <h2 id="to-title" className="text-xl font-bold">{target ? t("other") : t("choose")}</h2>
        {targets.filter((x) => x.id !== target?.id).length === 0 ? (
          <p className="text-muted-foreground">{t("none", { days: DAYS_AHEAD })}</p>
        ) : (
          <ul className="divide-y rounded-md border bg-card">
            {targets
              .filter((x) => x.id !== target?.id)
              .map((x) => (
                <li key={x.id}>
                  <Link href={`/departures/${d.id}/move?ticket=${ticket.id}&to=${x.id}`} className="flex min-h-14 items-center justify-between gap-3 p-3">
                    <span className="grid min-w-0 gap-0.5">
                      <span className="num font-semibold">{x.id === d.id ? t("sameBus") : label(x)}</span>
                      <span className="num text-sm break-words text-muted-foreground">
                        {x.vehicle} · {t("free", { count: x.seats - x.sold })}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
          </ul>
        )}
      </section>
    </div>
  );
}
