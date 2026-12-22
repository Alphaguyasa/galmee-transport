import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CircleCheck, ClipboardList, Printer, ReceiptText, ScanLine } from "lucide-react";
import { z } from "zod";
import { setDepartureStatusAction, setParcelStatusAction, voidTicketAction } from "@/actions/transport";
import { ActionForm } from "@/components/transport/action-form";
import { Roll } from "@/components/transport/roll";
import { StandbySection } from "@/components/transport/standby-section";
import { SaleForm } from "@/components/transport/sale-form";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/config";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { checkWindowOpen } from "@/lib/ticket-check";
import { listWaiting } from "@/server/dal/standby";
import { getDeparture, listParcelsToLoad, type DepartureStatus } from "@/server/dal/transport";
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
  const soldSeat = z.coerce.number().int().min(1).max(80).safeParse(sold).data;
  const placeNo = z.coerce.number().int().min(1).max(99).safeParse(place).data;
  const [found, waiting, t, tStandby, tCheck, tStatus, tMethods, tManifest, tTicket, { profile, userId }, locale, tSettle] = await Promise.all([
    getDeparture(id), listWaiting(id), getTranslations("sale"), getTranslations("standby"), getTranslations("check"), getTranslations("departureStatus"), getTranslations("methods"), getTranslations("manifest"), getTranslations("ticket"), getSession(), getLocale() as Promise<Locale>, getTranslations("settlement"),
  ]);
  if (!found) notFound();
  const { departure: d, tickets } = found;
  const canManage = profile.role !== "staff";
  const canSell = d.status === "scheduled" || d.status === "boarding" || d.status === "departed";
  const canLoad = d.status === "scheduled" || d.status === "boarding";
  // Parcels for this route still at the office; a failed read only hides the section.
  const [toLoad, tLoad] = await Promise.all([canLoad ? listParcelsToLoad(d.routeId).catch(() => []) : Promise.resolve([]), getTranslations("loadParcels")]);
  const takenSeats = new Set(tickets.map((x) => x.seat));
  const freeSeats = Array.from({ length: d.seats }, (_, i) => i + 1).filter((s) => !takenSeats.has(s));
  const canCheck = tickets.length > 0 && d.status !== "cancelled" && checkWindowOpen(d.departsAt);
  const canCancel = canManage && (d.status === "scheduled" || d.status === "boarding") && tickets.length === 0 && waiting.length === 0;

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

      {soldSeat ? (
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-accent px-3 py-2 font-semibold text-accent-foreground">
          {t("soldNote", { seat: soldSeat })}
          <Link href={`/departures/${d.id}/ticket?seat=${soldSeat}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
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
        {canCancel ? (
          <ActionForm action={setDepartureStatusAction} submitLabel={t("action_cancelled")} variant="destructive" className="grid gap-1">
            <input type="hidden" name="departure" value={d.id} />
            <input type="hidden" name="status" value="cancelled" />
          </ActionForm>
        ) : null}
      </div>

      {toLoad.length > 0 ? (
        <details className="rounded-md border bg-card p-3">
          <summary className="flex min-h-10 cursor-pointer items-center font-semibold">{tLoad("title", { count: toLoad.length })}</summary>
          <p className="pb-1 text-sm text-muted-foreground">{tLoad("hint")}</p>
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
        <SaleForm key={soldSeat ?? 0} departure={d.id} seats={d.seats} taken={tickets.map((x) => x.seat)} canOnboard={d.status === "departed"} />
      ) : (
        <p className="text-muted-foreground">{t("closed")}</p>
      )}

      <section className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">{t("ticketsTitle")}</h2>
          {tickets.length > 0 ? (
            <span className="flex flex-wrap gap-2">
              <Link href={`/departures/${d.id}/manifest`} className={buttonVariants({ variant: "outline" })}>
                <ClipboardList aria-hidden />
                {tManifest("open")}
              </Link>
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
                <div className="num flex items-baseline justify-between gap-2">
                  <span className="flex items-baseline gap-3">
                    <span className="font-semibold">{t("seatLabel", { seat: x.seat })}</span>
                    <Link href={`/departures/${d.id}/ticket?seat=${x.seat}`} className="text-sm text-primary underline underline-offset-4">
                      {tTicket("printLink")}
                    </Link>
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
    </div>
  );
}
