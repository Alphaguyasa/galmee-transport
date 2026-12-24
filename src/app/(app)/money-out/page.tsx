import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { recordMove, strikeOutMove } from "@/actions/cash-moves";
import { CashMoveForm, CashMoveList } from "@/components/galmee/cash-moves-card";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";
import { LATE_DAYS, expensesByCategory, moveStrings, moveTotals } from "@/lib/galmee/cash-moves";
import { addisDay, formatEthMonth, monthPeriod, shiftDay } from "@/lib/galmee/eth-calendar";
import { listCashMoves } from "@/server/dal/cash-moves";
import { getSession } from "@/server/dal/session";

/** Expenses, what the owner took, what went to the bank and change put in: written down when it happens. */
export default async function MoneyOutPage() {
  const { userId, profile } = await getSession();
  // A seller writes what the drawer paid for a bus as a trip cost, which the evening count knows; this is the office's own drawer.
  if (profile.role === "staff") redirect("/my-day");
  const [locale, t] = await Promise.all([getLocale() as Promise<Locale>, getTranslations("cash")]);
  const s = moveStrings(locale);
  const today = addisDay();
  const month = monthPeriod(today);
  const week = shiftDay(today, -LATE_DAYS);
  const moves = await listCashMoves(month.fromDay < week ? month.fromDay : week, today);
  const recent = moves.filter((m) => m.day >= week);
  const thisMonth = moves.filter((m) => m.day >= month.fromDay);
  const byCategory = expensesByCategory(thisMonth);

  return (
    <div className="grid grid-cols-1 gap-6 md:max-w-xl">
      <Link href="/cash" className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary">
        <ChevronLeft className="size-4" aria-hidden />
        {t("title")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{s.title}</h1>
        <p className="text-muted-foreground">{s.hint}</p>
      </div>
      <CashMoveForm lang={locale} today={today} manager onRecord={recordMove} />
      <section aria-labelledby="recent-title" className="grid grid-cols-1 gap-2">
        <h2 id="recent-title" className="text-lg font-bold">{s.list}</h2>
        <CashMoveList
          lang={locale}
          today={today}
          userId={userId}
          manager
          moves={recent}
          birr={Object.fromEntries(recent.map((m) => [m.id, formatBirr(m.amount, locale)]))}
          onStrikeOut={strikeOutMove}
        />
      </section>
      <section aria-labelledby="month-title" className="grid grid-cols-1 gap-2">
        <h2 id="month-title" className="text-lg font-bold">
          {s.month} · {formatEthMonth(month.ethYear, month.ethMonth, locale)}
        </h2>
        {byCategory.length === 0 ? (
          <p className="text-muted-foreground">{s.monthNone}</p>
        ) : (
          <ListSheet>
            {byCategory.map((c) => (
              <ListRow key={c.category} title={s.categories[c.category]} className="items-center" right={<span className="num font-semibold">{formatBirr(c.amount, locale)}</span>} />
            ))}
            <ListRow title={s.total} className="items-center" right={<span className="num font-bold">{formatBirr(moveTotals(thisMonth).expenses, locale)}</span>} />
          </ListSheet>
        )}
      </section>
    </div>
  );
}
