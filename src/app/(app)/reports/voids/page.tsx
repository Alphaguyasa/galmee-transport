import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addDays, addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { VOID_FLAG_PCT, voidReview } from "@/lib/void-review";
import { listVoidReview } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

const WINDOWS = [7, 30] as const;

/**
 * Voided tickets (owner and manager): per seller, tickets sold and voided in the period with the
 * share (over 5% flagged), then every void with its reason and who voided it.
 */
export default async function VoidsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const { days: raw } = await searchParams;
  const days = WINDOWS.find((w) => String(w) === raw) ?? 7;
  const to = addisToday();
  const from = addDays(to, -(days - 1));
  const [t, locale, review] = await Promise.all([getTranslations("voids"), getLocale() as Promise<Locale>, listVoidReview(from, to)]);
  const sellers = voidReview(review.tickets);
  const birr = (n: number) => formatBirr(n, locale);

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1">
        <Link href="/reports" className="text-sm text-primary underline-offset-4 hover:underline">
          {t("back")}
        </Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint", { pct: VOID_FLAG_PCT })}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t("window")}>
        {WINDOWS.map((w) => (
          <Link
            key={w}
            href={`/reports/voids?days=${w}`}
            aria-current={w === days ? "page" : undefined}
            className={cn(buttonVariants({ variant: w === days ? "default" : "outline" }), w !== days && "bg-card")}
          >
            {t("lastDays", { days: w })}
          </Link>
        ))}
      </nav>
      {sellers.length === 0 ? (
        <p className="rounded-md border bg-card p-4 text-muted-foreground">{t("noTickets")}</p>
      ) : (
        <ul className="grid rounded-md border bg-card">
          {sellers.map((s) => (
            <li key={s.sellerId ?? "none"} className="grid gap-0.5 border-b p-3 text-sm last:border-b-0">
              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 font-semibold break-words">{s.sellerId ? (review.names.get(s.sellerId) ?? t("unknown")) : t("unknown")}</span>
                <span className={cn("num font-semibold", s.flagged && "text-urgent")}>{t("share", { pct: s.pct })}</span>
              </span>
              <span className="num text-muted-foreground">
                {t("counts", { sold: s.sold, voided: s.voided })}
                {s.voided > 0 ? ` · ${birr(s.voidedAmount)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      <section className="grid gap-2" aria-labelledby="voids-list">
        <h2 id="voids-list" className="text-lg font-bold">{t("listTitle", { count: review.voided.length })}</h2>
        {review.voided.length === 0 ? (
          <p className="text-muted-foreground">{t("none")}</p>
        ) : (
          <ul className="grid">
            {review.voided.map((v) => (
              <li key={v.id} className="grid gap-0.5 border-b py-2 text-sm">
                <span className="num flex flex-wrap justify-between gap-x-3">
                  <span className="font-medium">
                    {v.route} · {formatEthiopianDate(v.departsAt, locale, { withEra: false })} {addisTime(v.departsAt)}
                  </span>
                  <span className="font-semibold">{birr(v.fare)}</span>
                </span>
                <span className="text-muted-foreground">
                  {t("seat", { seat: v.seat })} · {t("by", { sold: v.soldBy || t("unknown"), voided: v.voidedBy || t("unknown") })}
                </span>
                <span className="break-words">{v.reason ? t("reason", { reason: v.reason }) : t("noReason")}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
