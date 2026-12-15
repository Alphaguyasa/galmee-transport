import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addDays, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { phoneKey, regularPassengers } from "@/lib/regular-passengers";
import { cn } from "@/lib/utils";
import { listPassengerTickets } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

const WINDOWS = [30, 90] as const;
const queryParam = z.string().trim().max(20);

/**
 * Regular passengers (owner and manager): people who travelled twice or more in the period,
 * found by the phone number on their tickets, most trips first, with the routes they ride.
 */
export default async function PassengersPage({ searchParams }: { searchParams: Promise<{ days?: string; q?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const { days: raw, q } = await searchParams;
  const days = WINDOWS.find((w) => String(w) === raw) ?? 90;
  const query = queryParam.safeParse(q ?? "").data ?? "";
  const from = addDays(addisToday(), -(days - 1));
  const [t, locale, tickets] = await Promise.all([getTranslations("passengers"), getLocale() as Promise<Locale>, listPassengerTickets(from)]);
  const all = regularPassengers(tickets);
  const key = query ? phoneKey(query) : "";
  const people = key ? all.filter((p) => p.phone.includes(key.replace(/^0/, ""))) : all;

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint", { days })}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t("window")}>
        {WINDOWS.map((w) => (
          <Link
            key={w}
            href={`/passengers?days=${w}`}
            aria-current={w === days ? "page" : undefined}
            className={cn(buttonVariants({ variant: w === days ? "default" : "outline" }), w !== days && "bg-card")}
          >
            {t("lastDays", { days: w })}
          </Link>
        ))}
      </nav>
      <form action="/passengers" className="flex items-end gap-2">
        <input type="hidden" name="days" value={days} />
        <div className="grid min-w-0 flex-1 gap-2">
          <Label htmlFor="q">{t("search")}</Label>
          <Input id="q" name="q" defaultValue={query} inputMode="tel" autoComplete="off" />
        </div>
        <Button type="submit" size="lg">{t("searchAction")}</Button>
      </form>
      {people.length === 0 ? (
        <p className="rounded-md border bg-card p-4 text-muted-foreground">{query ? t("noMatch") : t("empty")}</p>
      ) : (
        <>
          <p className="text-sm font-semibold">{t("count", { count: people.length })}</p>
          <ul className="grid">
            {people.map((p) => (
              <li key={p.phone} className="grid gap-0.5 border-b py-3 text-sm">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="min-w-0 font-semibold break-words">{p.name ?? t("noName")}</span>
                  <span className="num font-semibold">{t("trips", { count: p.trips })}</span>
                </span>
                <span className="num flex flex-wrap justify-between gap-x-3 text-muted-foreground">
                  <a href={`tel:${p.phone}`} className="underline underline-offset-4">
                    {p.phone}
                  </a>
                  <span>{formatBirr(p.spent, locale)}</span>
                </span>
                <span className="break-words">{p.routes.join(" · ")}</span>
                <span className="text-muted-foreground">{t("last", { date: formatEthiopianDate(p.lastTrip, locale, { withEra: false }) })}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
