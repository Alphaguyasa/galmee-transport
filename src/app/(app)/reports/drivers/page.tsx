import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addDays, addisTime, addisToday } from "@/lib/day";
import { LONG_DAY_HOURS, driverDays } from "@/lib/driver-days";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { cn } from "@/lib/utils";
import { listDriverTrips } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

const WINDOWS = [7, 14] as const;

/**
 * Driver days (owner and manager): per driver and day, trips driven and the hours from the first
 * departure to the last arrival; days over 14 hours are flagged, newest day first.
 */
export default async function DriverDaysPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const { days: raw } = await searchParams;
  const days = WINDOWS.find((w) => String(w) === raw) ?? 7;
  const to = addisToday();
  const from = addDays(to, -(days - 1));
  const [t, locale, trips] = await Promise.all([getTranslations("driverDays"), getLocale() as Promise<Locale>, listDriverTrips(from, to)]);
  const rows = driverDays(trips);
  const long = rows.filter((r) => r.long).length;

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1">
        <Link href="/reports" className="text-sm text-primary underline-offset-4 hover:underline">
          {t("back")}
        </Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint", { hours: LONG_DAY_HOURS })}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t("window")}>
        {WINDOWS.map((w) => (
          <Link
            key={w}
            href={`/reports/drivers?days=${w}`}
            aria-current={w === days ? "page" : undefined}
            className={cn(buttonVariants({ variant: w === days ? "default" : "outline" }), w !== days && "bg-card")}
          >
            {t("lastDays", { days: w })}
          </Link>
        ))}
      </nav>
      {long > 0 ? (
        <p className="flex items-start gap-2 rounded-md border border-urgent/40 bg-urgent/10 p-3 text-sm font-semibold">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-urgent" />
          {t("longCount", { count: long, hours: LONG_DAY_HOURS })}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="rounded-md border bg-card p-4 text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid">
          {rows.map((r) => (
            <li key={`${r.driverId}-${r.day}`} className="grid gap-0.5 border-b py-2 text-sm">
              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 font-semibold break-words">{r.driver || t("unknown")}</span>
                <span className={cn("num font-semibold", r.long && "text-urgent")}>
                  {r.hours === null ? t("open") : t("hours", { hours: r.hours })}
                </span>
              </span>
              <span className="num text-muted-foreground">
                {formatEthiopianDate(r.day, locale, { withEra: false })} · {t("trips", { count: r.trips })} · {addisTime(r.start)}
                {r.end ? `–${addisTime(r.end)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
