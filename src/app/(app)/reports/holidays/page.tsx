import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Roll } from "@/components/transport/roll";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addDays, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { HOLIDAY_NAMES, HOLIDAY_STRINGS } from "@/lib/galmee/holidays";
import { DAYS_AROUND, FULL_PCT, holidayPlan, lastYearDay, travelHolidays, type PlanDeparture } from "@/lib/holiday-plan";
import { cn } from "@/lib/utils";
import { listDeparturesRange } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

const USUAL_DAYS = 28;

/** Departures between two days with their Addis day, as the plan counts them. */
async function departures(from: string, to: string): Promise<PlanDeparture[]> {
  return (await listDeparturesRange(from, to)).map((d) => ({ ...d, day: addisToday(new Date(d.departsAt)) }));
}

/**
 * Holidays ahead (owner and manager): for the days around the chosen holiday, what each route carried around the same
 * feast last year, what is on the board now, and how many trips are still missing.
 */
export default async function HolidayPlanPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const { day: raw } = await searchParams;
  const today = addisToday();
  const [t, locale] = await Promise.all([getTranslations("holidays"), getLocale() as Promise<Locale>]);
  const holidays = travelHolidays(today);
  const chosen = holidays.find((h) => h.day === raw) ?? holidays[0];
  const last = chosen ? lastYearDay(chosen.code, chosen.day) : null;
  const [lastYear, now, usual] = chosen
    ? await Promise.all([
        last ? departures(addDays(last, -DAYS_AROUND), addDays(last, DAYS_AROUND)) : [],
        departures(addDays(chosen.day, -DAYS_AROUND), addDays(chosen.day, DAYS_AROUND)),
        departures(addDays(today, -USUAL_DAYS), addDays(today, -1)),
      ])
    : [[], [], []];
  const plan = chosen ? holidayPlan({ holiday: chosen.day, lastHoliday: last, today, lastYear, now, usual, usualDays: USUAL_DAYS }) : [];
  const missing = plan.reduce((n, r) => n + r.missing, 0);
  const hasHistory = lastYear.length > 0;
  const weekday = (day: string) => t(`weekdays.${new Date(`${day}T00:00:00Z`).getUTCDay()}`);

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-4">
      <div className="grid gap-1">
        <Link href="/reports" className="text-sm text-primary underline-offset-4 hover:underline">{t("back")}</Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      {!chosen ? (
        <p className="rounded-md border bg-card p-4 text-muted-foreground">{t("none")}</p>
      ) : (
        <>
          <nav className="flex flex-wrap gap-2" aria-label={t("choose")}>
            {holidays.map((h) => (
              <Link
                key={h.code}
                href={`/reports/holidays?day=${h.day}`}
                aria-current={h.day === chosen.day ? "page" : undefined}
                className={cn(buttonVariants({ variant: h.day === chosen.day ? "default" : "outline" }), "h-auto min-h-11 py-2 text-left whitespace-normal", h.day !== chosen.day && "bg-card")}
              >
                {HOLIDAY_NAMES[h.code][locale]}
              </Link>
            ))}
          </nav>
          <section className="grid gap-1 rounded-md border bg-card p-3" aria-labelledby="holiday-name">
            <h2 id="holiday-name" className="text-lg font-bold">{HOLIDAY_NAMES[chosen.code][locale]}</h2>
            <p className="num text-sm text-muted-foreground">
              {weekday(chosen.day)}, {formatEthiopianDate(chosen.day, locale)}
              {chosen.expected ? ` · ${HOLIDAY_STRINGS[locale].moon}` : ""}
            </p>
            {!hasHistory ? (
              <p className="text-sm">{t("noHistory")}</p>
            ) : missing > 0 ? (
              <p className="font-semibold">{t("missingTotal", { count: missing })}</p>
            ) : (
              <p className="font-semibold text-money-in">{t("enough")}</p>
            )}
          </section>
          {plan.length === 0 ? <p className="rounded-md border bg-card p-4 text-muted-foreground">{t("noRoutes")}</p> : null}
          {plan.map((r) => (
            <section key={r.routeId} className="grid gap-2 rounded-md border bg-card p-3" aria-label={`${r.origin} → ${r.destination}`}>
              <Roll origin={r.origin} destination={r.destination} />
              {r.usualTrips !== null ? <p className="num text-sm text-muted-foreground">{t("usual", { count: r.usualTrips })}</p> : null}
              <ul className="grid">
                {r.days.map((d) => (
                  <li key={d.offset} className="num grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 border-t py-2 text-sm">
                    <span className="grid min-w-0 gap-0.5">
                      <span className="font-semibold">
                        {weekday(d.day)}, {formatEthiopianDate(d.day, locale, { withEra: false })}
                        {d.offset === 0 ? ` · ${t("theDay")}` : ""}
                      </span>
                      {d.last ? (
                        <span className="text-muted-foreground">
                          {t("lastYear", { trips: d.last.trips, sold: d.last.sold })}
                          {d.last.full !== null ? ` · ${t(d.last.full >= FULL_PCT ? "wasFull" : "fill", { pct: d.last.full })}` : ""}
                        </span>
                      ) : hasHistory ? (
                        <span className="text-muted-foreground">{t("noTripsLast")}</span>
                      ) : null}
                    </span>
                    <span className="grid justify-items-end gap-0.5">
                      <Link href={`/?day=${d.day}`} className="underline underline-offset-4">{t("planned", { count: d.trips })}</Link>
                      {d.missing ? (
                        <Link href={`/departures/new?day=${d.day}&route=${r.routeId}`} className="inline-flex min-h-10 items-center font-semibold text-urgent underline underline-offset-4">
                          {t("missing", { count: d.missing })}
                        </Link>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
