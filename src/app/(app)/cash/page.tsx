import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { recordHandoverAction, reverseHandoverAction } from "@/actions/transport";
import { CheckCircle2, CircleAlert, CirclePlus, HandCoins, Smartphone, Wallet } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { LateDay } from "@/components/galmee/late-day";
import { UnsentDay } from "@/components/galmee/unsent-day";
import { StatusBadge } from "@/components/galmee/status-badge";
import { ActionForm } from "@/components/transport/action-form";
import { CostSection } from "@/components/transport/cost-section";
import { DayNav } from "@/components/transport/day-nav";
import { MessageShare } from "@/components/transport/message-share";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/config";
import { moneySum } from "@/lib/day-sales";
import { cashDaySummary } from "@/lib/cash-day-summary";
import { addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { drawerCash, moveStrings, moveTotals } from "@/lib/galmee/cash-moves";
import { givenBackOn, givenCash, lateReturnHref } from "@/lib/late-returns";
import { formatBirr } from "@/lib/money";
import { costTotals } from "@/lib/trip-costs";
import { cn } from "@/lib/utils";
import { listCashMoves } from "@/server/dal/cash-moves";
import { listCharterPayments } from "@/server/dal/day-sales";
import { listDayCosts } from "@/server/dal/costs";
import { listLateReturns } from "@/server/dal/late-returns";
import { listHandovers, listSetup, reconcile } from "@/server/dal/transport";
import { listStandbyDue } from "@/server/dal/standby";
import { getSession } from "@/server/dal/session";
import { daySchema } from "@/server/validation";

export default async function CashPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { profile, tenant } = await getSession();
  if (profile.role === "staff") redirect("/");
  const { day: dayRaw } = await searchParams;
  const today = addisToday();
  const day = daySchema.safeParse(dayRaw).data && dayRaw! <= today ? dayRaw! : today;
  const [t, rows, handovers, locale, tSum, tStandby, due, costs, tCosts, tPayments, setup, moves, hires, late, tTicket, tParcels, tMethods] = await Promise.all([
    getTranslations("cash"),
    reconcile(day),
    listHandovers(day),
    getLocale() as Promise<Locale>,
    getTranslations("cashSummary"),
    getTranslations("standby"),
    listStandbyDue(),
    listDayCosts(day),
    getTranslations("costs"),
    getTranslations("payments"),
    listSetup(),
    listCashMoves(day, day),
    listCharterPayments(day),
    listLateReturns(day),
    getTranslations("ticket"),
    getTranslations("parcels"),
    getTranslations("methods"),
  ]);
  // The office's own drawer: what was handed in and paid for hires in cash, with what was put in or left since.
  const s = moveStrings(locale);
  const moved = moveTotals(moves);
  const taken = moneySum([...handovers.filter((h) => !h.reversed), ...hires.filter((h) => h.method === "cash")]);
  const drawer = drawerCash(taken, moved);
  const buses = setup.vehicles.filter((v) => v.active).map((v) => ({ value: v.id, label: v.name ? `${v.name} (${v.plate})` : v.plate }));
  const costTotal = costTotals(costs).total;
  const given = givenBackOn(late, day);
  const no = { ticket: (n: number) => tTicket("seat", { seat: n }), parcel: (n: number) => tParcels("waybill", { no: n }), standby: (n: number) => tStandby("place", { number: n }) };
  const summary = cashDaySummary(rows);
  const summaryText = [
    `${tenant.name} · ${formatEthiopianDate(day, locale)}`,
    tSum("sold", { amount: formatBirr(summary.sold, locale), tickets: summary.tickets, parcels: summary.parcels }),
    ...(costTotal > 0 ? [tCosts("summary", { amount: formatBirr(costTotal, locale) })] : []),
    ...(givenCash(given) > 0 ? [t("givenSummary", { amount: formatBirr(givenCash(given), locale) })] : []),
    tSum("handed", { amount: formatBirr(summary.handed, locale) }),
    summary.short > 0 ? tSum("short", { amount: formatBirr(summary.short, locale) }) : tSum("noShort"),
    ...summary.shortRows.map((r) => `- ${r.label}: ${formatBirr(r.short, locale)}`),
  ].join("\n");
  const short = rows.reduce((sum, r) => sum + (r.short > 0 ? r.short : 0), 0);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <Link href="/cash/history" className="text-sm font-semibold text-primary underline underline-offset-4">
          {t("historyLink")}
        </Link>
      </div>
      <DayNav path="/cash" day={day} maxToday />
      <UnsentDay lang={locale} />
      <LateDay lang={locale} day={day} birr={(n) => formatBirr(n, locale)} />
      <Link href={`/cash/digital?day=${day}`} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 justify-self-start bg-card whitespace-normal")}>
        <Smartphone aria-hidden />
        {tPayments("link")}
      </Link>
      {due.length > 0 ? (
        <section aria-labelledby="standby-due" className="grid gap-2 rounded-md border border-urgent/40 bg-urgent/10 p-3">
          <h2 id="standby-due" className="font-semibold">
            {tStandby("dueTitle", { count: due.length, amount: formatBirr(due.reduce((sum, w) => sum + w.fare, 0), locale) })}
          </h2>
          <p className="text-sm">{tStandby("dueHint")}</p>
          <ul className="grid">
            {due.map((w) => (
              <li key={w.id} className="border-t border-urgent/40 py-1 text-sm">
                <Link href={`/departures/${w.departureId}`} className="num flex min-h-10 flex-wrap items-center justify-between gap-x-3 underline underline-offset-4">
                  <span className="min-w-0 break-words">
                    {[w.name ?? tStandby("place", { number: w.number }), w.phone, `${w.origin} → ${w.destination}`, `${formatEthiopianDate(w.departsAt, locale, { withEra: false })} ${addisTime(w.departsAt)}`].filter(Boolean).join(" · ")}
                  </span>
                  <span className="font-semibold">{formatBirr(w.fare, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState icon={Wallet} message={t("empty")} />
      ) : (
        <>
          <MoneySummaryCard
            tone={short > 0 ? "owed" : "in"}
            size={short > 0 ? "lg" : "md"}
            label={short > 0 ? t("short") : t("settled")}
            figure={short > 0 ? formatBirr(short, locale) : t("allIn")}
          />
          <ListSheet className="md:grid md:grid-cols-2 md:divide-y-0">
            {rows.map((r) => {
              const key = r.sellerId ?? r.vehicleId ?? r.label;
              return (
                <li key={key} className="grid gap-2 p-3 md:border-b md:odd:border-r">
                  <div className="flex items-start justify-between gap-2">
                    <div className="grid min-w-0 gap-0.5">
                      <span className="truncate font-semibold">{r.label}</span>
                      <span className="num text-sm text-muted-foreground">
                        {t(r.kind)} · {t("activity", { tickets: r.tickets, parcels: r.parcels })}
                      </span>
                    </div>
                    {r.short > 0 ? (
                      <StatusBadge tone="urgent" icon={CircleAlert}>{t("short")} {formatBirr(r.short, locale)}</StatusBadge>
                    ) : r.short < 0 ? (
                      <StatusBadge tone="warn" icon={CirclePlus}>{r.expected < 0 ? tCosts("owed") : t("over")} {formatBirr(-r.short, locale)}</StatusBadge>
                    ) : (
                      <StatusBadge tone="ok" icon={CheckCircle2}>{t("settled")}</StatusBadge>
                    )}
                  </div>
                  <dl className="num grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-muted-foreground">{r.expected < 0 ? tCosts("owed") : t("expected")}</dt><dd className="font-semibold">{formatBirr(Math.abs(r.expected), locale)}</dd></div>
                    <div><dt className="text-muted-foreground">{t("handed")}</dt><dd className="font-semibold">{formatBirr(r.handed, locale)}</dd></div>
                  </dl>
                  <ActionForm key={r.handed} action={recordHandoverAction} offline="handover" submitLabel={t("record")} doneLabel={t("recorded")} variant="outline" className="grid grid-cols-[minmax(5rem,1fr)_auto] items-center gap-2">
                    <input type="hidden" name="day" value={day} />
                    <input type="hidden" name="kind" value={r.kind} />
                    <input type="hidden" name="subject" value={r.sellerId ?? r.vehicleId ?? ""} />
                    <Input name="amount" inputMode="decimal" required defaultValue={r.short > 0 ? String(r.short) : ""} aria-label={t("amount")} autoComplete="off" />
                  </ActionForm>
                </li>
              );
            })}
          </ListSheet>
          <details className="rounded-md border bg-card p-3">
            <summary className="flex min-h-10 cursor-pointer items-center font-medium">{tSum("title")}</summary>
            <p className="pb-2 text-sm text-muted-foreground">{tSum("hint")}</p>
            <MessageShare phone={null} text={summaryText} />
          </details>
        </>
      )}

      {given.length > 0 ? (
        <section className="grid grid-cols-1 gap-2" aria-labelledby="given-title">
          <h2 id="given-title" className="text-xl font-bold">{t("givenTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("givenHint")}</p>
          <ListSheet>
            {given.map((g) => (
              <ListRow
                key={g.id}
                href={lateReturnHref(g)}
                prefetch={false}
                title={<span className="num">{[no[g.kind](g.no), g.who].filter(Boolean).join(" · ")}</span>}
                sub={
                  <>
                    <span className="num break-words">{[g.route, t("givenSold", { day: formatEthiopianDate(g.soldDay, locale, { withEra: false }) })].filter(Boolean).join(" · ")}</span>
                    <span className="break-words">{[t("givenBy", { name: g.giver }), g.reason].filter(Boolean).join(" · ")}</span>
                  </>
                }
                right={
                  <>
                    <span className="num font-semibold">{`−${formatBirr(g.amount, locale)}`}</span>
                    <span className="text-sm text-muted-foreground">{tMethods(g.method)}</span>
                  </>
                }
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      <section className="grid grid-cols-1 gap-2" aria-labelledby="costs-title">
        <h2 id="costs-title" className="text-xl font-bold">{tCosts("title")}</h2>
        <CostSection key={day} costs={costs} vehicles={buses} day={day} canManage />
      </section>

      <section className="grid grid-cols-1 gap-2" aria-labelledby="office-title">
        <h2 id="office-title" className="text-xl font-bold">{t("office")}</h2>
        <MoneySummaryCard
          tone={drawer < 0 ? "warn" : "band"}
          size="md"
          label={s.drawer}
          figure={formatBirr(drawer, locale)}
          sub={
            <>
              <span className="block">{s.drawerHow(formatBirr(taken, locale), formatBirr(moved.cashIn, locale), formatBirr(moved.cashOut, locale))}</span>
              {drawer < 0 ? <span className="block font-semibold text-foreground">{s.drawerMinus}</span> : null}
            </>
          }
        />
        <p className="text-sm text-muted-foreground">{t("officeHint")}</p>
        <Link href="/money-out" className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 justify-self-start bg-card whitespace-normal")}>
          <HandCoins aria-hidden />
          {s.link}
        </Link>
      </section>

      <section className="grid gap-2">
        <h2 className="text-xl font-bold">{t("handovers")}</h2>
        {handovers.length === 0 ? <p className="text-muted-foreground">{t("noHandovers")}</p> : (
          <ListSheet>
            {handovers.map((h) => (
              <ListRow
                key={h.id}
                className={h.reversed ? "text-muted-foreground" : undefined}
                title={<span className={h.reversed ? "line-through" : undefined}>{h.who}</span>}
                right={<span className={`num font-semibold ${h.reversed ? "line-through" : ""}`}>{formatBirr(h.amount, locale)}</span>}
                sub={
                  <>
                    {h.note ? <span>{h.note}</span> : null}
                    {h.reversed ? (
                      <span>{t("reversed")}</span>
                    ) : (
                      <ActionForm action={reverseHandoverAction} submitLabel={t("reverse")} variant="outline" className="grid justify-items-start gap-1">
                        <input type="hidden" name="handover" value={h.id} />
                        <input type="hidden" name="day" value={day} />
                      </ActionForm>
                    )}
                  </>
                }
              />
            ))}
          </ListSheet>
        )}
      </section>
    </div>
  );
}
