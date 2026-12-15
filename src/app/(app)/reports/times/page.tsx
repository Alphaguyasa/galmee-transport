import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Roll } from "@/components/transport/roll";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addDays, addisTime, addisToday } from "@/lib/day";
import { FULL_FILL, LOW_FILL, departureTimes } from "@/lib/departure-times";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { cn } from "@/lib/utils";
import { listDeparturesRange } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

const WINDOWS = [14, 30, 60] as const;

/**
 * Departure times (owner and manager): per route and clock time over the last weeks, how many
 * trips ran, seats sold on average and how full they went, so times that always fill and times
 * that run half empty stand out.
 */
export default async function DepartureTimesPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const { days: raw } = await searchParams;
  const days = WINDOWS.find((w) => String(w) === raw) ?? 30;
  const to = addDays(addisToday(), -1);
  const from = addDays(to, -(days - 1));
  const [t, locale, departures] = await Promise.all([getTranslations("times"), getLocale() as Promise<Locale>, listDeparturesRange(from, to)]);
  const routes = departureTimes(departures.map((d) => ({ ...d, time: addisTime(d.departsAt) })));

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1">
        <Link href="/reports" className="text-sm text-primary underline-offset-4 hover:underline">
          {t("back")}
        </Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("period", { from: formatEthiopianDate(from, locale, { withEra: false }), to: formatEthiopianDate(to, locale) })}
        </p>
        <p className="text-sm text-muted-foreground">{t("hint", { low: LOW_FILL, full: FULL_FILL })}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t("window")}>
        {WINDOWS.map((w) => (
          <Link
            key={w}
            href={`/reports/times?days=${w}`}
            aria-current={w === days ? "page" : undefined}
            className={cn(buttonVariants({ variant: w === days ? "default" : "outline" }), w !== days && "bg-card")}
          >
            {t("lastDays", { days: w })}
          </Link>
        ))}
      </nav>
      {routes.length === 0 ? (
        <p className="rounded-md border bg-card p-4 text-muted-foreground">{t("empty")}</p>
      ) : (
        routes.map((r) => (
          <section key={r.routeId} className="grid gap-2 rounded-md border bg-card p-3" aria-label={`${r.origin} → ${r.destination}`}>
            <Roll origin={r.origin} destination={r.destination} />
            <ul className="grid">
              {r.slots.map((s) => {
                const tone = s.fill === null ? "" : s.fill >= FULL_FILL ? "text-money-in" : s.fill < LOW_FILL ? "text-urgent" : "";
                return (
                  <li key={s.time} className="num grid grid-cols-[4rem_1fr_auto] items-baseline gap-x-3 border-t py-2 text-sm">
                    <span className="text-base font-bold">{s.time}</span>
                    <span className="text-muted-foreground">
                      {t("trips", { count: s.trips })} · {t("avgSold", { sold: s.avgSold })}
                      {s.emptySeats > 0 ? ` · ${t("empty_seats", { count: s.emptySeats })}` : ""}
                    </span>
                    <span className={cn("font-semibold", tone)}>
                      {s.fill === null ? "–" : s.fill >= FULL_FILL ? t("full", { pct: s.fill }) : s.fill < LOW_FILL ? t("low", { pct: s.fill }) : `${s.fill}%`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
