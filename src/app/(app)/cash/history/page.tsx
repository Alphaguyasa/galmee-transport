import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, CircleAlert, History } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListSheet } from "@/components/galmee/list-row";
import { StatusBadge } from "@/components/galmee/status-badge";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getShortHistory } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

const WINDOWS = [7, 14, 30] as const;

/** Who came up short at the end of the day, and how often, over the last 7, 14 or 30 days. Owner and manager. */
export default async function ShortHistoryPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const { days: raw } = await searchParams;
  const days = WINDOWS.find((d) => String(d) === raw) ?? 14;
  const [t, tCash, rows, locale] = await Promise.all([
    getTranslations("shortHistory"),
    getTranslations("cash"),
    getShortHistory(addisToday(), days),
    getLocale() as Promise<Locale>,
  ]);
  const birr = (n: number) => formatBirr(n, locale);
  const date = (d: string) => formatEthiopianDate(d, locale, { withEra: false });

  return (
    <div className="grid gap-4 md:max-w-2xl">
      <div className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t("window")}>
        {WINDOWS.map((d) => (
          <Link
            key={d}
            href={`/cash/history?days=${d}`}
            aria-current={d === days ? "page" : undefined}
            className={cn(buttonVariants({ variant: d === days ? "default" : "outline" }), d !== days && "bg-card")}
          >
            {t("lastDays", { days: d })}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <EmptyState icon={History} message={t("empty")} />
      ) : (
        <ListSheet>
          {rows.map((r) => (
            <li key={`${r.kind}:${r.id}`} className="grid gap-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="grid min-w-0 gap-0.5">
                  <span className="truncate font-semibold">{r.label}</span>
                  <span className="num text-sm text-muted-foreground">
                    {tCash(r.kind)} · {t("daysShort", { short: r.shortDays, days: r.days })}
                  </span>
                </div>
                {r.short > 0 ? (
                  <StatusBadge tone="urgent" icon={CircleAlert}>
                    {tCash("short")} {birr(r.short)}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="ok" icon={CheckCircle2}>
                    {tCash("settled")}
                  </StatusBadge>
                )}
              </div>
              <p className="num text-sm text-muted-foreground">{t("totals", { expected: birr(r.expected), handed: birr(r.handed) })}</p>
              {r.shortDays > 0 ? (
                <details>
                  <summary className="min-h-11 cursor-pointer text-sm font-semibold text-primary">{t("showDays")}</summary>
                  <ul className="num grid gap-1 pt-1 text-sm">
                    {r.history
                      .filter((h) => h.short !== 0)
                      .map((h) => (
                        <li key={h.day} className="flex justify-between gap-2 border-b py-1">
                          <span>{date(h.day)}</span>
                          <span className={h.short > 0 ? "font-semibold text-urgent" : "text-muted-foreground"}>
                            {h.short > 0 ? `−${birr(h.short)}` : `+${birr(-h.short)}`}
                          </span>
                        </li>
                      ))}
                  </ul>
                </details>
              ) : null}
            </li>
          ))}
        </ListSheet>
      )}
      <Link href="/cash" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "justify-self-start bg-card")}>
        {t("back")}
      </Link>
    </div>
  );
}
