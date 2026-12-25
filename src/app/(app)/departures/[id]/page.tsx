import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeftRight, CircleCheck, Coins, ClipboardList, MessageSquareText, Printer, ReceiptText, ScanLine } from "lucide-react";
import { z } from "zod";
import { loadAllParcelsAction, setDepartureStatusAction, setParcelStatusAction, voidTicketAction } from "@/actions/transport";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { ActionForm } from "@/components/transport/action-form";
import { Roll } from "@/components/transport/roll";
import { StandbySection } from "@/components/transport/standby-section";
import { SaleForm } from "@/components/transport/sale-form";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/config";
import { addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { parseSeats } from "@/lib/seats";
import { cn } from "@/lib/utils";
import { checkWindowOpen } from "@/lib/ticket-check";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { listChanges } from "@/server/dal/changes";
import { listCorrections } from "@/server/dal/corrections";
import { listWaiting } from "@/server/dal/standby";
import { getDeparture, listDepartureParcels, listNextWithSeats, listParcelsToLoad, type DepartureStatus } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

const NEXT: Record<DepartureStatus, ("boarding" | "departed" | "arrived")[]> = {
  scheduled: ["boarding", "departed"],
  boarding: ["departed"],
  departed: ["arrived"],
  arrived: [],
  cancelled: [],
};

export default async function DeparturePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sold?: string; place?: string }> }) {
  const [{ id }, { sold, place }] = await Promise.all([params, searchParams]);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const soldSeats = parseSeats(sold);
  const placeNo = z.coerce.number().int().min(1).max(99).safeParse(place).data;
  const [found, waiting, t, tStandby, tCheck, tStatus, tMethods, tManifest, tTicket, { profile, userId }, locale, tSettle, tTell, changes, tChange, tMove, tCosts] = await Promise.all([
    getDeparture(id), listWaiting(id), getTranslations("sale"), getTranslations("standby"), getTranslations("check"), getTranslations("departureStatus"), getTranslations("methods"), getTranslations("manifest"), getTranslations("ticket"), getSession(), getLocale() as Promise<Locale>, getTranslations("settlement"), getTranslations("tell"),
    // A log that could not be read only stays out of sight.
    listChanges(id).catch(() => []), getTranslations("changeDeparture"), getTranslations("moveTicket"),
    getTranslations("costs"),
  ]);
  if (!found) notFound();
  const { departure: d, tickets } = found;
  const canManage = profile.role !== "staff";
  const canSell = d.status === "scheduled" || d.status === "boarding" || d.status === "departed";
  const canLoad = d.status === "scheduled" || d.status === "boarding";
  // Parcels for this route still at the office; a failed read only hides the section.
  const [toLoad, tLoad] = await Promise.all([canLoad ? listParcelsToLoad(d.routeId).catch(() => []) : Promise.resolve([]), getTranslations("loadParcels")]);
  // Null: this database cannot correct tickets yet. A log that could not be read stays out of sight too.
  const [corrected, tCorrect] = await Promise.all([tickets.length > 0 ? listCorrections("ticket", tickets.map((x) => x.id)).catch(() => null) : Promise.resolve(null), getTranslations("correct")]);
  const takenSeats = new Set(tickets.map((x) => x.seat));
  const freeSeats = Array.from({ length: d.seats }, (_, i) => i + 1).filter((s) => !takenSeats.has(s));
  // Nobody else fits, or this bus is gone: the next ones with a seat. A failed read only hides them.
  const nextBuses = freeSeats.length === 0 || !canLoad ? await listNextWithSeats(d.routeId, new Date().toISOString(), d.id).catch(() => []) : [];
  const canCheck = tickets.length > 0 && d.status !== "cancelled" && checkWindowOpen(d.departsAt);
  const canCancel = canManage && (d.status === "scheduled" || d.status === "boarding") && tickets.length === 0 && waiting.length === 0;
  // Parcels already on a bus that may be cancelled: said beside the button. A failed read only hides the line.
  const onBus = canCancel ? (await listDepartureParcels(d.id).catch(() => [])).length : 0;

  return (
    <div className="grid grid-cols-1 gap-4">
      <Link href="/" className="text-sm text-primary underline-offset-4 hover:underline">{t("backToBoard")}</Link>
      <h1 className="sr-only">{t("title")}</h1>
      <Roll origin={d.origin} destination={d.destination} />
      <div className="flex items-baseline justify-between gap-2">
        <span className="num text-2xl font-bold">{addisTime(d.departsAt)}</span>
        <span className="font-semibold">{tStatus(d.status)}</span>
      </div>
      <p className="num text-sm text-muted-foreground">
        {formatEthiopianDate(d.departsAt, locale)} · {d.vehicle}{d.driver ? ` · ${d.driver}` : ""} · {formatBirr(d.fare, locale)} · {t("seatsSold", { sold: d.sold, seats: d.seats })}
      </p>

      {soldSeats.length > 0 ? (
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-accent px-3 py-2 font-semibold text-accent-foreground">
          {soldSeats.length === 1 ? t("soldNote", { seat: soldSeats[0] }) : t("soldMany", { seats: soldSeats.join(", ") })}
          <Link href={`/departures/${d.id}/ticket?seat=${soldSeats.join(",")}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Printer aria-hidden />
            {tTicket("print")}
          </Link>
        </p>
      ) : null}

      {placeNo && waiting.some((w) => w.number === placeNo) ? (
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-accent px-3 py-2 font-semibold text-accent-foreground">
          {tStandby("soldNote", { number: placeNo })}
          <Link href={`/departures/${d.id}/standby?place=${placeNo}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Printer aria-hidden />
            {tStandby("print")}
          </Link>
        </p>
      ) : null}

      {canCheck ? (
        <Link href={`/departures/${d.id}/check`} className={buttonVariants({ variant: "outline", size: "lg" })}>
          <ScanLine aria-hidden />
          {d.checked > 0 ? tCheck("linkCount", { checked: d.checked, sold: d.sold }) : tCheck("link")}
        </Link>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {NEXT[d.status].map((status) => (
          <ActionForm key={status} action={setDepartureStatusAction} submitLabel={t(`action_${status}`)} variant="outline" className="grid gap-1">
            <input type="hidden" name="departure" value={d.id} />
            <input type="hidden" name="status" value={status} />
          </ActionForm>
        ))}
        {canManage && canLoad ? (
          <Link href={`/departures/${d.id}/change`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
            <ArrowLeftRight aria-hidden />
            {tChange("title")}
          </Link>
        ) : null}
        {d.status !== "cancelled" ? (
          <Link href={`/departures/${d.id}/costs`} prefetch={false} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
            <Coins aria-hidden />
            {tCosts("title")}
          </Link>
        ) : null}
        {canCancel ? (
          <ActionForm action={setDepartureStatusAction} submitLabel={t("action_cancelled")} variant="destructive" className="grid gap-1">
            <input type="hidden" name="departure" value={d.id} />
            <input type="hidden" name="status" value="cancelled" />
          </ActionForm>
        ) : null}
      </div>
      {onBus > 0 ? <p className="rounded-md bg-band p-3 text-sm">{t("parcelsOnBus", { count: onBus, change: tChange("title") })}</p> : null}

      {toLoad.length > 0 ? (
        <details className="rounded-md border bg-card p-3">
          <summary className="flex min-h-10 cursor-pointer items-center font-semibold">{tLoad("title", { count: toLoad.length })}</summary>
          <p className="pb-1 text-sm text-muted-foreground">{tLoad("hint")}</p>
          {toLoad.length > 1 ? (
            <ActionForm action={loadAllParcelsAction} submitLabel={tLoad("loadAll", { count: toLoad.length })} className="grid gap-1 pb-3">
              <input type="hidden" name="departure" value={d.id} />
              {toLoad.map((p) => <input key={p.id} type="hidden" name="parcel" value={p.id} />)}
            </ActionForm>
          ) : null}
          <ul className="grid">
            {toLoad.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm">
                <span className="grid min-w-0 gap-0.5">
                  <span className="num font-semibold">{tLoad("waybill", { no: p.waybillNo })}</span>
                  <span className="break-words text-muted-foreground">
                    {p.receiverName} · {p.description}
                    {p.weight ? ` · ${tLoad("kg", { kg: p.weight })}` : ""}
                  </span>
                </span>
                <ActionForm action={setParcelStatusAction} submitLabel={tLoad("load")} variant="outline">
                  <input type="hidden" name="parcel" value={p.id} />
                  <input type="hidden" name="status" value="loaded" />
                  <input type="hidden" name="departure" value={d.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <StandbySection departure={d.id} waiting={waiting} freeSeats={freeSeats} taking={canLoad} canManage={canManage} userId={userId} />

      {canSell && freeSeats.length === 0 ? (
        <p className="font-semibold">{tStandby("full")}</p>
      ) : canSell ? (
        <SaleForm key={soldSeats.join(",")} departure={d.id} seats={d.seats} taken={tickets.map((x) => x.seat)} canOnboard={d.status === "departed"} fare={d.fare} />
      ) : (
        <p className="text-muted-foreground">{t("closed")}</p>
      )}

      {nextBuses.length > 0 ? (
        <section aria-labelledby="next-title" className="grid gap-2">
          <h2 id="next-title" className="text-lg font-bold">{t("nextBuses", { to: d.destination })}</h2>
          <ListSheet>
            {nextBuses.map((n) => (
              <ListRow
                key={n.id}
                href={`/departures/${n.id}`}
                title={<span className="num">{addisDay(new Date(n.departsAt)) === addisToday() ? addisTime(n.departsAt) : `${formatEthiopianDate(n.departsAt, locale, { withEra: false })}, ${addisTime(n.departsAt)}`}</span>}
                sub={<span className="break-words">{n.vehicle} · {formatBirr(n.fare, locale)}</span>}
                right={<span className="num font-semibold">{t("seatsLeft", { count: n.seats - n.sold })}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      <section className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">{t("ticketsTitle")}</h2>
          {tickets.length > 0 ? (
            <span className="flex flex-wrap gap-2">
              <Link href={`/departures/${d.id}/manifest`} className={buttonVariants({ variant: "outline" })}>
                <ClipboardList aria-hidden />
                {tManifest("open")}
              </Link>
              {d.status !== "arrived" && d.status !== "cancelled" ? (
                <Link href={`/departures/${d.id}/tell`} prefetch={false} className={buttonVariants({ variant: "outline" })}>
                  <MessageSquareText aria-hidden />
                  {tTell("open")}
                </Link>
              ) : null}
              <Link href={`/departures/${d.id}/settlement`} className={buttonVariants({ variant: "outline" })}>
                <ReceiptText aria-hidden />
                {tSettle("open")}
              </Link>
            </span>
          ) : null}
        </div>
        {tickets.length === 0 ? (
          <p className="text-muted-foreground">{t("noTickets")}</p>
        ) : (
          <ul>
            {tickets.map((x) => (
              <li key={x.id} className="grid gap-2 border-b py-3">
                <div className="num flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="flex items-baseline flex-wrap gap-x-3 whitespace-nowrap">
                    <span className="font-semibold">{t("seatLabel", { seat: x.seat })}</span>
                    <Link href={`/departures/${d.id}/ticket?seat=${x.seat}`} className="text-sm text-primary underline underline-offset-4">
                      {tTicket("printLink")}
                    </Link>
                    {!x.checkedAt && x.channel === "office" && (canLoad || canManage) && d.status !== "cancelled" ? (
                      <Link href={`/departures/${d.id}/move?ticket=${x.id}`} className="text-sm text-primary underline underline-offset-4">
                        {tMove("link")}
                      </Link>
                    ) : null}
                    {corrected && (canLoad || canManage) && d.status !== "cancelled" ? (
                      <Link href={`/departures/${d.id}/passenger?ticket=${x.id}`} className="text-sm text-primary underline underline-offset-4">
                        {tCorrect("link")}
                      </Link>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-2">
                    {tMethods(x.method)} · {t(x.channel)}
                    {x.checkedAt ? <CircleCheck role="img" aria-label={tCheck("checkedAt", { time: addisTime(x.checkedAt) })} className="size-4 shrink-0 text-money-in" /> : null}
                  </span>
                </div>
                {x.phone || x.name ? <p className="num text-sm text-muted-foreground">{[x.name, x.phone].filter(Boolean).join(" · ")}</p> : null}
                {canManage ? (
                  <ActionForm action={voidTicketAction} submitLabel={t("void")} doneLabel={t("voided")} variant="outline" className="grid grid-cols-[1fr_auto] items-center gap-2">
                    <input type="hidden" name="ticket" value={x.id} />
                    <input type="hidden" name="departure" value={d.id} />
                    <Input name="reason" required minLength={2} maxLength={300} placeholder={t("voidReason")} aria-label={t("voidReason")} />
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {changes.length > 0 ? (
        <section className="grid gap-2" aria-labelledby="changes-title">
          <h2 id="changes-title" className="text-xl font-bold">{tChange("log")}</h2>
          <ul className="divide-y rounded-md border bg-card">
            {changes.map((c) => (
              <li key={c.id} className="grid gap-0.5 p-3 text-sm">
                <span className="num font-semibold">
                  {c.kind === "ticket"
                    ? tMove(c.was.departure === d.id ? "logSeat" : "logBus", { from: c.was.seat ?? 0, to: c.became.seat ?? 0, time: c.was.departs_at ? addisTime(c.was.departs_at) : "" })
                    : [
                        c.was.departs_at !== c.became.departs_at && c.was.departs_at && c.became.departs_at ? tChange("logTime", { from: addisTime(c.was.departs_at), to: addisTime(c.became.departs_at) }) : null,
                        c.was.vehicle !== c.became.vehicle ? tChange("logBus") : null,
                        c.was.driver !== c.became.driver ? tChange("logDriver") : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                </span>
                {c.reason ? <span className="break-words">{c.reason}</span> : null}
                <span className="num text-muted-foreground">
                  {formatEthiopianDate(addisDay(new Date(c.at)), locale, { withEra: false })}, {addisTime(c.at)}
                  {c.byName ? ` · ${c.byName}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
