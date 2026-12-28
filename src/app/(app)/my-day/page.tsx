import { Package, Ticket } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { DayNav } from "@/components/transport/day-nav";
import { UnsentNote } from "@/components/transport/unsent-note";
import type { Locale } from "@/i18n/config";
import { addisTime, addisToday } from "@/lib/day";
import { sellerDay } from "@/lib/day-sales";
import { givenBackOn, givenCash } from "@/lib/late-returns";
import { formatBirr } from "@/lib/money";
import { costTotals } from "@/lib/trip-costs";
import { listDayCosts } from "@/server/dal/costs";
import { listDaySales } from "@/server/dal/day-sales";
import { listLateReturns } from "@/server/dal/late-returns";
import { getSession } from "@/server/dal/session";
import { daySchema } from "@/server/validation";

/** What the person logged in sold on a day and the cash that should be in the drawer, before the office counts it. */
export default async function MyDayPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { userId, profile } = await getSession();
  const today = addisToday();
  const asked = daySchema.safeParse((await searchParams).day).data;
  const day = asked && asked <= today ? asked : today;
  const [t, tMethods, tTicket, tParcels, tStandby, locale, sales, costs, late] = await Promise.all([
    getTranslations("myDay"), getTranslations("methods"), getTranslations("ticket"), getTranslations("parcels"), getTranslations("standby"), getLocale() as Promise<Locale>,
    listDaySales(day, userId), listDayCosts(day), listLateReturns(day),
  ]);
  const sum = sellerDay(sales, costTotals(costs.filter((c) => c.byId === userId)).office, givenCash(givenBackOn(late, day, userId)));
  const lines = [
    { label: t("cash"), amount: sum.cash },
    ...(sum.costs > 0 ? [{ label: t("costs"), amount: -sum.costs }] : []),
    ...(sum.givenBack > 0 ? [{ label: t("givenBack"), amount: -sum.givenBack }] : []),
    ...sum.other.map((o) => ({ label: t("paidBy", { method: tMethods(o.method) }), amount: o.total })),
    ...(sum.onboard > 0 ? [{ label: t("onboard"), amount: sum.onboard }] : []),
  ];
  const label = { ticket: (no: number) => tTicket("seat", { seat: no }), parcel: (no: number) => tParcels("waybill", { no }), standby: (no: number) => tStandby("place", { number: no }), charter: () => "" };

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{profile.fullName}</p>
      </div>
      <DayNav path="/my-day" day={day} maxToday />
      <UnsentNote />
      {sales.length === 0 && sum.costs === 0 && sum.givenBack === 0 ? (
        <EmptyState icon={Ticket} message={t("empty")} />
      ) : (
        <>
          <MoneySummaryCard
            label={sum.toHandIn < 0 ? t("owed") : t("toHandIn")}
            figure={formatBirr(Math.abs(sum.toHandIn), locale)}
            sub={t("counts", { tickets: sum.tickets, parcels: sum.parcels, standby: sum.standby })}
          />
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
          <dl className="num grid gap-1 rounded-md border bg-card p-3 text-sm">
            {lines.map((l) => (
              <div key={l.label} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <dt>{l.label}</dt>
                <dd className="font-semibold">{l.amount < 0 ? `−${formatBirr(-l.amount, locale)}` : formatBirr(l.amount, locale)}</dd>
              </div>
            ))}
          </dl>
          {sales.length > 0 ? (
            <section aria-labelledby="sales-title" className="grid gap-2">
              <h2 id="sales-title" className="text-lg font-bold">{t("list", { count: sales.length })}</h2>
              <ListSheet>
                {sales.map((s) => (
                  <ListRow
                    key={s.id}
                    href={s.href}
                    prefetch={false}
                    mark={s.kind === "parcel" ? <Package aria-hidden className="size-4 text-muted-foreground" /> : <Ticket aria-hidden className="size-4 text-muted-foreground" />}
                    title={<span className="num">{label[s.kind](s.no)}</span>}
                    sub={
                      <>
                        <span className="break-words">{s.route}</span>
                        <span className="num break-words">{[addisTime(s.at), s.who, s.phone].filter(Boolean).join(" · ")}</span>
                      </>
                    }
                    right={
                      <>
                        <span className="num font-semibold">{formatBirr(s.amount, locale)}</span>
                        <span className="text-sm text-muted-foreground">{s.onboard ? `${tMethods(s.method)}, ${t("onBus")}` : tMethods(s.method)}</span>
                      </>
                    }
                  />
                ))}
              </ListSheet>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
