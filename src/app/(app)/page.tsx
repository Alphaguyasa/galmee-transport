import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Bus, BusFront, CheckCircle2, Clock, DoorOpen, Fuel, Navigation, Search, TriangleAlert, Tv, Wallet, XCircle } from "lucide-react";
import { z } from "zod";
import { copyDeparturesAction } from "@/actions/transport";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListSheet } from "@/components/galmee/list-row";
import { StatusBadge } from "@/components/galmee/status-badge";
import { ActionForm } from "@/components/transport/action-form";
import { DayNav } from "@/components/transport/day-nav";
import { HolidayReminder } from "@/components/transport/holiday-reminder";
import { LateCheckList } from "@/components/transport/late-check-list";
import { PaperReminder } from "@/components/transport/paper-reminder";
import { Roll } from "@/components/transport/roll";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n/config";
import { addDays, addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { boardGroups, boardRoutes } from "@/lib/board-groups";
import { hiredTrips, instant } from "@/lib/charters";
import { formatBirr } from "@/lib/money";
import { tripClashes, usualMinutes } from "@/lib/trip-clashes";
import { yesterdayBrief } from "@/lib/yesterday-buses";
import { hiredBuses } from "@/server/dal/charters";
import { busReportRange, listBoard, listTimedTrips, reconcile, type DepartureDTO } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";
import { daySchema } from "@/server/validation";
import { ThemeSetting } from "@/components/galmee/theme-setting";

const STATUS = {
  scheduled: { tone: "neutral", icon: Clock },
  boarding: { tone: "sync", icon: DoorOpen },
  departed: { tone: "warn", icon: Navigation },
  arrived: { tone: "ok", icon: CheckCircle2 },
  cancelled: { tone: "urgent", icon: XCircle },
} as const;

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ day?: string; route?: string; added?: string; busy?: string }> }) {
  const { day: dayRaw, route: routeParam, added: addedRaw, busy: busyRaw } = await searchParams;
  // One route only, kept while going from day to day.
  const routeRaw = z.string().uuid().safeParse(routeParam).data ?? null;
  const day = daySchema.safeParse(dayRaw).data ?? addisToday();
  const locale = (await getLocale()) as Locale;
  const [t, tStatus, tTv, tFuel, tHoliday, departures, { profile }] = await Promise.all([getTranslations("board"), getTranslations("departureStatus"), getTranslations("tvBoard"), getTranslations("fuel"), getTranslations("holidays"), listBoard(day), getSession()]);
  const canManage = profile.role !== "staff";
  // A failed read of the hired buses only leaves out the warning.
  const [hired, tCharters, tFind, tMine] = await Promise.all([
    hiredBuses(day).catch(() => []),
    getTranslations("charters"),
    getTranslations("findTicket"),
    getTranslations("myDay"),
  ]);
  const hiredTripsHere = hiredTrips(departures.map((d) => ({ ...d, departsAt: instant(d.departsAt) })), hired);
  // Owner and manager, on today's board: yesterday per bus. A failing report leaves the section out, never the page.
  // After scheduling the same departure on several days: how many days it went on.
  const count = (raw: string | undefined) => (raw && /^\d{1,2}$/.test(raw) ? Number(raw) : 0);
  const added = count(addedRaw);
  const busy = count(busyRaw);
  const yesterday = addDays(addisToday(), -1);
  const brief =
    canManage && day === addisToday()
      ? await Promise.all([busReportRange(yesterday, yesterday), reconcile(yesterday), getTranslations("yesterday")])
          .then(([buses, counts, tY]) => ({ data: yesterdayBrief(buses, counts.filter((c) => c.kind === "vehicle")), tY }))
          .catch(() => null)
      : null;
  // A plan for today or later is checked for a bus or driver sent out again before the trip before can be over.
  const clashes =
    canManage && day >= addisToday() && departures.length > 1
      ? await Promise.all([listTimedTrips(addDays(addisToday(), -30), yesterday), getTranslations("clash")])
          .then(([trips, tC]) => ({ list: tripClashes(departures, usualMinutes(trips)), tC }))
          .catch(() => null)
      : null;

  const routes = boardRoutes(departures);
  const shown = routeRaw ? departures.filter((d) => d.routeId === routeRaw) : departures;
  const groups = boardGroups(shown);

  const row = (d: DepartureDTO) => {
    const closed = d.status === "arrived" || d.status === "cancelled";
    const status = STATUS[d.status];
    return (
      <li key={d.id}>
        <Link
          href={`/departures/${d.id}`}
          className={`grid gap-2 p-3 focus-visible:bg-band focus-visible:outline-none active:bg-band ${closed ? "bg-muted/50" : ""}`}
        >
          <Roll origin={d.origin} destination={d.destination} />
          <div className="flex items-center justify-between gap-2">
            <span className="num text-[1.5625rem] leading-tight font-bold">{addisTime(d.departsAt)}</span>
            <StatusBadge tone={status.tone} icon={status.icon}>{tStatus(d.status)}</StatusBadge>
          </div>
          <div className="num flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-muted-foreground">
            <span className="min-w-0 break-words">{d.vehicle}{d.driver ? ` · ${d.driver}` : ""}</span>
            <span>{t("seatsSold", { sold: d.sold, seats: d.seats })}{d.checked > 0 ? ` · ${t("checked", { checked: d.checked })}` : ""}</span>
          </div>
          <span className="num text-sm font-semibold">{formatBirr(d.fare, locale)}</span>
        </Link>
      </li>
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        {canManage ? (
          <div className="flex gap-2">
            <Link href="/board" className={cn(buttonVariants({ variant: "outline" }), "hidden md:inline-flex")}>
              <Tv aria-hidden />
              {tTv("open")}
            </Link>
            <Link href="/departures/new" className={buttonVariants({ variant: "outline" })}>{t("schedule")}</Link>
          </div>
        ) : null}
      </div>
      <LateCheckList />
      {canManage && added > 0 ? (
        <p role="status" className="rounded-md bg-accent p-3 text-sm font-semibold text-accent-foreground">
          {t("added", { count: added })}
          {busy > 0 ? ` ${t("addedBusy", { count: busy })}` : ""}
        </p>
      ) : null}
      <DayNav path="/" day={day} keep={routeRaw ? { route: routeRaw } : undefined} />
      <div className="flex flex-wrap gap-2">
        <Link href="/tickets" className={cn(buttonVariants({ variant: "outline" }), "min-h-11 bg-card")}>
          <Search aria-hidden />
          {tFind("link")}
        </Link>
        <Link href="/my-day" className={cn(buttonVariants({ variant: "outline" }), "min-h-11 bg-card")}>
          <Wallet aria-hidden />
          {tMine("link")}
        </Link>
        <Link href="/fuel" className={cn(buttonVariants({ variant: "outline" }), "min-h-11 bg-card")}>
          <Fuel aria-hidden />
          {tFuel("link")}
        </Link>
        {canManage ? (
          <Link href="/charters" className={cn(buttonVariants({ variant: "outline" }), "min-h-11 bg-card")}>
            <BusFront aria-hidden />
            {tCharters("link")}
          </Link>
        ) : null}
      </div>
      {hiredTripsHere.length > 0 ? (
        <section aria-labelledby="hired-title" className="grid gap-1 rounded-md border border-urgent/40 bg-urgent/10 p-3 text-sm">
          <h2 id="hired-title" className="flex items-start gap-2 font-semibold">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-urgent" />
            {tCharters("clash", { count: hiredTripsHere.length })}
          </h2>
          <ul className="grid">
            {hiredTripsHere.map((d) => (
              <li key={d.id}>
                <Link href={`/departures/${d.id}`} className="num inline-flex min-h-10 items-center underline underline-offset-4">
                  {addisTime(d.departsAt)} · {d.destination} · {d.vehicle}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {canManage && day === addisToday() ? <HolidayReminder today={day} locale={locale} label={tHoliday("remind")} /> : null}
      {canManage && day === addisToday() ? <PaperReminder today={day} /> : null}
      {brief && brief.data.buses.length > 0 ? (
        <details className="rounded-md border bg-card p-3" open={brief.data.shortBuses > 0}>
          <summary className="flex min-h-10 cursor-pointer flex-wrap items-center gap-x-2 font-semibold">
            {brief.tY("title")}
            <span className="num font-normal text-muted-foreground">
              {brief.tY("summary", { tickets: brief.data.tickets, takings: formatBirr(brief.data.takings, locale) })}
            </span>
          </summary>
          {brief.data.shortBuses > 0 ? (
            <p className="mt-1 flex items-start gap-2 text-sm font-semibold text-urgent">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {brief.tY("short", { count: brief.data.shortBuses, amount: formatBirr(brief.data.short, locale) })}
            </p>
          ) : null}
          <ul className="mt-2 grid">
            {brief.data.buses.map((b) => (
              <li key={b.vehicleId} className="grid gap-0.5 border-t py-2 text-sm">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="min-w-0 font-medium break-words">{b.label}</span>
                  <span className="num font-semibold">{formatBirr(b.takings, locale)}</span>
                </span>
                <span className="num text-muted-foreground">
                  {brief.tY("line", { trips: b.departures, tickets: b.tickets })}
                  {b.fill !== null ? ` · ${brief.tY("fill", { pct: b.fill })}` : ""}
                  {b.short > 0 ? <span className="font-semibold text-urgent">{` · ${brief.tY("busShort", { amount: formatBirr(b.short, locale) })}`}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {clashes && clashes.list.length > 0 ? (
        <section aria-labelledby="clash-title" className="grid gap-1 rounded-md border border-urgent/40 bg-urgent/10 p-3 text-sm">
          <h2 id="clash-title" className="flex items-start gap-2 font-semibold">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-urgent" />
            {clashes.tC("title")}
          </h2>
          <ul className="grid">
            {clashes.list.map((c) => (
              <li key={`${c.first.id}-${c.next.id}`} className="num">
                <Link href={`/departures/${c.next.id}`} className="inline-flex min-h-10 items-center underline underline-offset-4">
                  {clashes.tC(c.what, {
                    name: c.name, first: addisTime(c.first.departsAt), to: c.first.destination, next: addisTime(c.next.departsAt),
                    time: clashes.tC(c.minutes < 60 ? "minutes" : c.minutes % 60 === 0 ? "hours" : "hoursMinutes", { h: Math.floor(c.minutes / 60), m: c.minutes % 60 }),
                  })}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {departures.length === 0 ? (
        <>
          <EmptyState
            icon={Bus}
            message={canManage ? t("emptyManager") : t("empty")}
            action={canManage ? <Link href="/departures/new" className={buttonVariants()}>{t("schedule")}</Link> : undefined}
          />
          {canManage && day >= addisToday() ? (
            <section className="grid gap-2 rounded-md border bg-card p-3" aria-labelledby="copy-day-title">
              <h2 id="copy-day-title" className="font-semibold">{t("copyTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("copyHint")}</p>
              <div className="flex flex-wrap gap-2">
                {[addDays(day, -1), addDays(day, -7)].map((from) => (
                  <ActionForm key={from} action={copyDeparturesAction} submitLabel={t("copyFrom", { date: formatEthiopianDate(from, locale, { withEra: false }) })} variant="outline">
                    <input type="hidden" name="from" value={from} />
                    <input type="hidden" name="to" value={day} />
                  </ActionForm>
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <>
          {routes.length > 1 || (routeRaw && shown.length === 0) ? (
            <nav aria-label={t("routes")} className="flex flex-wrap gap-2">
              {[{ id: null, label: t("allRoutes") }, ...routes].map((r) => (
                <Link
                  key={r.id ?? "all"}
                  href={`/?${new URLSearchParams({ day, ...(r.id ? { route: r.id } : {}) })}`}
                  scroll={false}
                  aria-current={r.id === routeRaw ? "page" : undefined}
                  className={cn(buttonVariants({ variant: r.id === routeRaw ? "default" : "outline" }), "h-auto min-h-11 whitespace-normal", r.id !== routeRaw && "bg-card")}
                >
                  {r.label}
                </Link>
              ))}
            </nav>
          ) : null}
          {shown.length === 0 ? <p className="rounded-md border bg-card p-4 text-muted-foreground">{t("noneOnRoute")}</p> : null}
          {groups.open.length > 0 ? <ListSheet>{groups.open.map(row)}</ListSheet> : null}
          {groups.road.length > 0 ? (
            <section aria-labelledby="road-title" className="grid gap-2">
              <h2 id="road-title" className="text-lg font-bold">{t("onRoad", { count: groups.road.length })}</h2>
              <ListSheet>{groups.road.map(row)}</ListSheet>
            </section>
          ) : null}
          {groups.done.length > 0 ? (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{t("done", { count: groups.done.length })}</summary>
              <ListSheet className="mt-2">{groups.done.map(row)}</ListSheet>
            </details>
          ) : null}
        </>
      )}
      {/* On a phone the header has no room: the screen theme sits at the end of home (the side bar has it on wide screens). */}
      <ThemeSetting className="md:hidden" />
    </div>
  );
}
