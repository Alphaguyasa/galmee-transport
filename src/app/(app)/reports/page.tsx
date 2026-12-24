import Link from "next/link";
import { redirect } from "next/navigation";
import { Ban, CalendarDays, ChevronLeft, ChevronRight, Clock, Download, Timer, Users, Wallet } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { DayNav } from "@/components/transport/day-nav";
import type { Locale } from "@/i18n/config";
import { addDays, addisToday } from "@/lib/day";
import { ETHIOPIAN_MONTHS, formatEthiopianDate } from "@/lib/ethiopian-date";
import { withQuietBuses } from "@/lib/bus-rows";
import { charterIncome } from "@/lib/charters";
import { fuelByBus, type BusFuel as BusFuelTotals } from "@/lib/fuel";
import { formatBirr } from "@/lib/money";
import { compareEthMonth, ethMonthOf, ethMonthRange, formatMonthParam, parseMonthParam, parseWeekEnd, shiftEthMonth, type EthMonth } from "@/lib/report-month";
import { busReportRange, listSetup, routeReport, routeReportRange, type RouteReportRow } from "@/server/dal/transport";
import { costsByBus, costsByKind, costsByRoute, perTrip } from "@/lib/trip-costs";
import { listCostsRange } from "@/server/dal/costs";
import { listHiresRange } from "@/server/dal/charters";
import { listFillsRange } from "@/server/dal/fuel";
import { getSession } from "@/server/dal/session";
import { daySchema } from "@/server/validation";

/** The owner's one-file copy of every record (served by /reports/export-all). */
async function ExportAll() {
  const t = await getTranslations("export");
  return (
    <section aria-labelledby="export-all" className="grid gap-2 border-t pt-5 md:max-w-md">
      <h2 id="export-all" className="text-lg font-bold">{t("title")}</h2>
      <p className="text-muted-foreground">{t("hint")}</p>
      <a
        href="/reports/export-all"
        download
        className="inline-flex h-12 items-center justify-center gap-2 justify-self-start rounded-md border bg-card px-5 font-semibold hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Download aria-hidden className="size-4" />
        {t("button")}
      </a>
    </section>
  );
}

type Search = { day?: string; view?: string; month?: string; end?: string };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const params = await searchParams;
  const [t, tHolidays, tTimes, tPass, tVoids, tDrivers, tSellers] = await Promise.all([
    getTranslations("report"),
    getTranslations("holidays"),
    getTranslations("times"),
    getTranslations("passengers"),
    getTranslations("voids"),
    getTranslations("driverDays"),
    getTranslations("sellers"),
  ]);
  const more = [
    { href: "/reports/sellers", icon: Wallet, label: tSellers("link") },
    { href: "/reports/voids", icon: Ban, label: tVoids("link") },
    { href: "/reports/times", icon: Clock, label: tTimes("link") },
    { href: "/reports/holidays", icon: CalendarDays, label: tHolidays("link") },
    { href: "/passengers", icon: Users, label: tPass("link") },
    { href: "/reports/drivers", icon: Timer, label: tDrivers("link") },
  ];
  const view = params.view === "month" || params.view === "week" ? params.view : "day";

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <nav aria-label={t("chooseView")} className="grid grid-cols-3 gap-1 rounded-md border bg-card p-1">
        <ViewLink href="/reports" active={view === "day"}>{t("viewDay")}</ViewLink>
        <ViewLink href="/reports?view=week" active={view === "week"}>{t("viewWeek")}</ViewLink>
        <ViewLink href="/reports?view=month" active={view === "month"}>{t("viewMonth")}</ViewLink>
      </nav>
      {view === "month" ? <MonthReport raw={params.month} /> : view === "week" ? <WeekReport raw={params.end} /> : <DayReport raw={params.day} />}
      <section aria-labelledby="more-reports" className="grid gap-2 border-t pt-5">
        <h2 id="more-reports" className="text-lg font-bold">{t("more")}</h2>
        <ListSheet>
          {more.map(({ href, icon: Icon, label }) => (
            <ListRow key={href} href={href} mark={<Icon aria-hidden className="size-5 text-muted-foreground" />} title={label} right={<ChevronRight aria-hidden className="size-5 text-muted-foreground" />} />
          ))}
        </ListSheet>
      </section>
      {profile.role === "owner" ? <ExportAll /> : null}
    </div>
  );
}

function ViewLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 items-center justify-center rounded font-semibold ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
    >
      {children}
    </Link>
  );
}

async function DayReport({ raw }: { raw?: string }) {
  const today = addisToday();
  const day = daySchema.safeParse(raw).data && raw! <= today ? raw! : today;
  const [t, rows, locale] = await Promise.all([getTranslations("report"), routeReport(day), getLocale() as Promise<Locale>]);
  return (
    <>
      <DayNav path="/reports" day={day} maxToday />
      {rows.length === 0 ? <p className="text-muted-foreground">{t("empty")}</p> : <RouteCards rows={rows} locale={locale} />}
    </>
  );
}

async function MonthReport({ raw }: { raw?: string }) {
  const current = ethMonthOf(addisToday());
  const month = parseMonthParam(raw, current);
  const { from, to } = ethMonthRange(month);
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("report");
  return (
    <PeriodReport
      from={from}
      to={to}
      exportQuery={`month=${formatMonthParam(month)}`}
      emptyText={t("emptyMonth")}
      nav={<MonthNav month={month} current={current} locale={locale} />}
    />
  );
}

async function WeekReport({ raw }: { raw?: string }) {
  const today = addisToday();
  const end = parseWeekEnd(raw, today);
  const from = addDays(end, -6);
  const [t, locale] = await Promise.all([getTranslations("report"), getLocale() as Promise<Locale>]);
  const isCurrent = end >= today;
  const href = (e: string) => `/reports?view=week&end=${e}`;
  return (
    <PeriodReport
      from={from}
      to={end}
      exportQuery={`end=${end}`}
      emptyText={t("emptyWeek")}
      nav={
        <nav aria-label={t("viewWeek")} className="flex items-center justify-between gap-2">
          <Link href={href(addDays(end, -7))} aria-label={t("previousWeek")} className="inline-flex size-12 items-center justify-center rounded-md border bg-card">
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
          <p className="num text-center font-semibold">
            {formatEthiopianDate(from, locale, { withEra: false })} – {formatEthiopianDate(end, locale)}
          </p>
          {isCurrent ? (
            <span className="size-12" aria-hidden />
          ) : (
            <Link href={href(addDays(end, 7) > today ? today : addDays(end, 7))} aria-label={t("nextWeek")} className="inline-flex size-12 items-center justify-center rounded-md border bg-card">
              <ChevronRight className="size-5" aria-hidden />
            </Link>
          )}
        </nav>
      }
    />
  );
}

async function PeriodReport({ from, to, exportQuery, emptyText, nav }: { from: string; to: string; exportQuery: string; emptyText: string; nav: React.ReactNode }) {
  const [t, routes, busRows, fills, locale, costs, tCosts, hired, tCharters, setup] = await Promise.all([
    getTranslations("report"),
    routeReportRange(from, to),
    busReportRange(from, to),
    listFillsRange(from, to),
    getLocale() as Promise<Locale>,
    listCostsRange(from, to),
    getTranslations("costs"),
    listHiresRange(from, to),
    getTranslations("charters"),
    listSetup(),
  ]);
  const hires = charterIncome(hired);
  const takings = routes.reduce((sum, r) => sum + r.ticketTotal + r.parcelTotal, 0) + hires.total;
  const fuel = fuelByBus(fills);
  const fuelCost = [...fuel.values()].reduce((sum, f) => sum + f.cost, 0);
  // Fuel is in the fuel book already.
  const busCosts = costsByBus(costs);
  const buses = withQuietBuses(busRows, setup.vehicles, fuel, busCosts, hires.byBus);
  const costTotal = [...busCosts.values()].reduce((sum, n) => sum + n, 0);
  const kinds = costsByKind(costs).filter((k) => k.kind !== "fuel");
  const tickets = routes.reduce((sum, r) => sum + r.tickets, 0);

  return (
    <>
      {nav}
      {routes.length === 0 && buses.length === 0 && hires.count === 0 ? (
        <p className="text-muted-foreground">{emptyText}</p>
      ) : (
        <>
          <dl className="num grid grid-cols-2 gap-3 rounded-md border bg-card p-3">
            <div><dt className="text-sm text-muted-foreground">{t("takings")}</dt><dd className="text-xl font-bold">{formatBirr(takings, locale)}</dd></div>
            <div><dt className="text-sm text-muted-foreground">{t("csvTickets")}</dt><dd className="text-xl font-bold">{tickets}</dd></div>
            {hires.count > 0 ? (
              <div>
                <dt className="text-sm text-muted-foreground">{tCharters("title")}</dt>
                <dd className="text-xl font-bold">{formatBirr(hires.total, locale)}</dd>
                <dd className="text-sm text-muted-foreground">{t("hires", { count: hires.count })}</dd>
              </div>
            ) : null}
            {fuelCost > 0 ? <div><dt className="text-sm text-muted-foreground">{t("fuel")}</dt><dd className="text-xl font-bold">{formatBirr(fuelCost, locale)}</dd></div> : null}
            {costTotal > 0 ? (
              <div>
                <dt className="text-sm text-muted-foreground">{tCosts("title")}</dt>
                <dd className="text-xl font-bold">{formatBirr(costTotal, locale)}</dd>
                <dd className="text-sm text-muted-foreground">{kinds.map((k) => `${tCosts(`kinds.${k.kind}`)} ${formatBirr(k.total, locale)}`).join(" · ")}</dd>
              </div>
            ) : null}
            {fuelCost + costTotal > 0 ? (
              <div><dt className="text-sm text-muted-foreground">{t(costTotal > 0 ? "afterCosts" : "afterFuel")}</dt><dd className="text-xl font-bold">{formatBirr(takings - fuelCost - costTotal, locale)}</dd></div>
            ) : null}
          </dl>

          <section aria-labelledby="by-route" className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="by-route" className="text-lg font-bold">{t("byRoute")}</h2>
              <CsvLink href={`/reports/export?kind=routes&${exportQuery}`}>{t("downloadRoutes")}</CsvLink>
            </div>
            <RouteCards rows={routes} locale={locale} costs={costsByRoute(costs)} />
            <p className="text-sm text-muted-foreground">{t("perTripHint")}</p>
          </section>

          <section aria-labelledby="by-bus" className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="by-bus" className="text-lg font-bold">{t("byBus")}</h2>
              <CsvLink href={`/reports/export?kind=buses&${exportQuery}`}>{t("downloadBuses")}</CsvLink>
            </div>
            <ul className="grid gap-3 md:grid-cols-2">
              {buses.map((b) => (
                <li key={b.vehicleId} className="grid gap-2 rounded-md border bg-card p-3">
                  <p className="num font-bold">{b.plate}{b.name ? <span className="ms-2 font-normal text-muted-foreground">{b.name}</span> : null}</p>
                  <dl className="num grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-muted-foreground">{t("departures")}</dt><dd className="font-semibold">{b.departures}</dd></div>
                    <div><dt className="text-muted-foreground">{t("seats")}</dt><dd className="font-semibold">{t("seatsSold", { tickets: b.tickets, seats: b.seats })}</dd></div>
                    <div><dt className="text-muted-foreground">{t("ticketTotal")}</dt><dd className="font-semibold">{formatBirr(b.ticketTotal, locale)}</dd></div>
                    <div><dt className="text-muted-foreground">{t("onboardCash")}</dt><dd className="font-semibold">{formatBirr(b.onboardCash, locale)}</dd></div>
                    <BusFuel fuel={fuel.get(b.vehicleId)} costs={busCosts.get(b.vehicleId) ?? 0} hires={hires.byBus.get(b.vehicleId) ?? 0} ticketTotal={b.ticketTotal} locale={locale} />
                  </dl>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}

/** Fuel of one bus in the period: birr and litres, birr per km where the odometer was written, and what tickets and hires leave after fuel and trip costs. */
async function BusFuel({ fuel, costs, hires, ticketTotal, locale }: { fuel?: BusFuelTotals; costs: number; hires: number; ticketTotal: number; locale: Locale }) {
  if (!fuel && costs === 0 && hires === 0) return null;
  const [t, tCosts, tCharters] = await Promise.all([getTranslations("report"), getTranslations("costs"), getTranslations("charters")]);
  return (
    <>
      {hires > 0 ? <div><dt className="text-muted-foreground">{tCharters("title")}</dt><dd className="font-semibold">{formatBirr(hires, locale)}</dd></div> : null}
      {fuel ? <div>
        <dt className="text-muted-foreground">{t("fuel")}</dt>
        <dd className="font-semibold">{t("fuelLine", { amount: formatBirr(fuel.cost, locale), litres: fuel.litres })}</dd>
        {fuel.birrPerKm !== null ? <dd className="text-muted-foreground">{t("perKm", { amount: formatBirr(fuel.birrPerKm, locale) })}</dd> : null}
      </div> : null}
      {costs > 0 ? <div><dt className="text-muted-foreground">{tCosts("title")}</dt><dd className="font-semibold">{formatBirr(costs, locale)}</dd></div> : null}
      <div>
        <dt className="text-muted-foreground">{t(hires > 0 ? "afterCosts" : costs > 0 ? "ticketsAfterCosts" : "ticketsAfterFuel")}</dt>
        <dd className="font-semibold">{formatBirr(ticketTotal + hires - (fuel?.cost ?? 0) - costs, locale)}</dd>
      </div>
    </>
  );
}

async function MonthNav({ month, current, locale }: { month: EthMonth; current: EthMonth; locale: Locale }) {
  const t = await getTranslations("report");
  const isCurrent = compareEthMonth(month, current) >= 0;
  const label = `${ETHIOPIAN_MONTHS[locale][month.month - 1]} ${month.year}`;
  const href = (m: EthMonth) => `/reports?view=month&month=${formatMonthParam(m)}`;
  return (
    <nav aria-label={t("viewMonth")} className="flex items-center justify-between gap-2">
      <Link href={href(shiftEthMonth(month, -1))} aria-label={t("previousMonth")} className="inline-flex size-12 items-center justify-center rounded-md border bg-card">
        <ChevronLeft className="size-5" aria-hidden />
      </Link>
      <p className="num text-center font-semibold">
        {label}
        {isCurrent ? <span className="ms-2 text-sm font-normal text-muted-foreground">{t("thisMonth")}</span> : null}
      </p>
      {isCurrent ? (
        <span className="size-12" aria-hidden />
      ) : (
        <Link href={href(shiftEthMonth(month, 1))} aria-label={t("nextMonth")} className="inline-flex size-12 items-center justify-center rounded-md border bg-card">
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      )}
    </nav>
  );
}

function CsvLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} download className="inline-flex min-h-11 items-center gap-2 rounded-md border bg-card px-3 text-sm font-semibold hover:bg-muted">
      <Download className="size-4" aria-hidden />
      {children}
    </a>
  );
}

/** `costs`: trip costs per route, for a longer period; then the average of a trip stands there too. */
async function RouteCards({ rows, locale, costs }: { rows: RouteReportRow[]; locale: Locale; costs?: Map<string, number> }) {
  const [t, tCosts] = await Promise.all([getTranslations("report"), getTranslations("costs")]);
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {rows.map((r) => (
        <li key={r.routeId} className="grid gap-2 rounded-md border bg-card p-3">
          <p className="num font-bold">{r.origin} → {r.destination}</p>
          <dl className="num grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-muted-foreground">{t("departures")}</dt><dd className="font-semibold">{r.departures}</dd></div>
            <div><dt className="text-muted-foreground">{t("seats")}</dt><dd className="font-semibold">{t("seatsSold", { tickets: r.tickets, seats: r.seats })}</dd></div>
            <div><dt className="text-muted-foreground">{t("ticketTotal")}</dt><dd className="font-semibold">{formatBirr(r.ticketTotal, locale)}</dd></div>
            <div><dt className="text-muted-foreground">{t("parcels")}</dt><dd className="font-semibold">{r.parcels} · {formatBirr(r.parcelTotal, locale)}</dd></div>
            {costs?.has(r.routeId) ? <div><dt className="text-muted-foreground">{tCosts("title")}</dt><dd className="font-semibold">− {formatBirr(costs.get(r.routeId)!, locale)}</dd></div> : null}
            {costs && r.departures > 0 ? <div><dt className="text-muted-foreground">{t("perTrip")}</dt><dd className="font-semibold">{formatBirr(perTrip(r, costs.get(r.routeId) ?? 0)!, locale)}</dd></div> : null}
          </dl>
        </li>
      ))}
    </ul>
  );
}
