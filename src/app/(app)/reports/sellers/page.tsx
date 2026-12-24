import Link from "next/link";
import { redirect } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addDays, addisToday } from "@/lib/day";
import { formatBirr } from "@/lib/money";
import { sellerTotals } from "@/lib/seller-totals";
import { cn } from "@/lib/utils";
import { listSoldRange } from "@/server/dal/day-sales";
import { getSession } from "@/server/dal/session";

const WINDOWS = [7, 30] as const;

/** Owner and manager: what each seller sold in the period, cash against Telebirr and bank, with an unusual share marked. */
export default async function SellersPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const { days: raw } = await searchParams;
  const days = WINDOWS.find((w) => String(w) === raw) ?? 7;
  const to = addisToday();
  const [t, tVoids, locale, sold] = await Promise.all([getTranslations("sellers"), getTranslations("voids"), getLocale() as Promise<Locale>, listSoldRange(addDays(to, -(days - 1)), to)]);
  const rows = sellerTotals(sold.lines);
  const birr = (n: number) => formatBirr(n, locale);

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1">
        <Link href="/reports" className="text-sm text-primary underline-offset-4 hover:underline">{tVoids("back")}</Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={tVoids("window")}>
        {WINDOWS.map((w) => (
          <Link
            key={w}
            href={`/reports/sellers?days=${w}`}
            aria-current={w === days ? "page" : undefined}
            className={cn(buttonVariants({ variant: w === days ? "default" : "outline" }), w !== days && "bg-card")}
          >
            {tVoids("lastDays", { days: w })}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-md border bg-card p-4 text-muted-foreground">{t("none")}</p>
      ) : (
        <ListSheet>
          {rows.map((r) => (
            <ListRow
              key={r.sellerId}
              title={sold.names.get(r.sellerId) ?? tVoids("unknown")}
              right={<span className="num font-semibold">{birr(r.total)}</span>}
              sub={
                <>
                  <span className="num">{t("counts", { tickets: r.tickets, parcels: r.parcels })}</span>
                  <span className="num">{t("cash", { amount: birr(r.cash) })}</span>
                  <span className="num">{t("other", { amount: birr(r.other), pct: r.otherPct })}</span>
                  {r.flagged ? (
                    <span className="flex items-start gap-1.5 font-semibold text-urgent">
                      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {t("flag")}
                    </span>
                  ) : null}
                </>
              }
            />
          ))}
        </ListSheet>
      )}
      <Link href="/cash/digital" className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 justify-self-start bg-card whitespace-normal")}>{t("check")}</Link>
    </div>
  );
}
