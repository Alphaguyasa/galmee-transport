import { Fuel, TrendingUp, TriangleAlert } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { FuelForm } from "@/components/transport/fuel-form";
import type { Locale } from "@/i18n/config";
import { addDays, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { CREEP_BASE_DAYS, CREEP_DAYS, fuelCreep, pctAbove, type FuelCreep } from "@/lib/fuel";
import { formatBirr } from "@/lib/money";
import { listFillsRange, listFuelStats, listStations } from "@/server/dal/fuel";
import { getSession } from "@/server/dal/session";

/** Fuel: write a fill (anyone in the company), and for owner and manager every bus with its usual, flagged ones first. */
export default async function FuelPage({ searchParams }: { searchParams: Promise<{ bus?: string }> }) {
  const { bus } = await searchParams;
  const [{ profile }, stats, stations, t, locale] = await Promise.all([
    getSession(), listFuelStats(), listStations(), getTranslations("fuel"), getLocale() as Promise<Locale>,
  ]);
  const today = addisToday();
  const canManage = profile.role !== "staff";
  const creeps = new Map<string, FuelCreep>();
  if (canManage && stats.length > 0) {
    const fills = await listFillsRange(addDays(today, 1 - CREEP_DAYS - CREEP_BASE_DAYS), today);
    for (const s of stats) {
      const creep = fuelCreep(fills.filter((f) => f.busId === s.busId), today);
      if (creep) creeps.set(s.busId, creep);
    }
  }
  const attention = (s: (typeof stats)[number]) => (s.last?.flagged ? 2 : 0) + (creeps.has(s.busId) ? 1 : 0);
  const label = (s: (typeof stats)[number]) => (s.name ? `${s.name} · ${s.plate}` : s.plate);
  const rows = [...stats].sort((a, b) => attention(b) - attention(a) || (b.last?.day ?? "").localeCompare(a.last?.day ?? ""));
  const flagged = stats.filter((s) => s.last?.flagged).length;

  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      {stats.length === 0 ? (
        <EmptyState icon={Fuel} message={t("noBuses")} />
      ) : (
        <section aria-labelledby="fuel-new" className="grid gap-3 rounded-md border bg-card p-4 md:max-w-md">
          <h2 id="fuel-new" className="text-lg font-bold">{t("newTitle")}</h2>
          <FuelForm
            key={bus ?? ""}
            buses={stats.map((s) => ({ id: s.busId, label: label(s), last: s.last }))}
            stations={stations}
            today={today}
            minDay={addDays(today, -7)}
            initialBus={stats.some((s) => s.busId === bus) ? bus : undefined}
          />
        </section>
      )}
      {canManage && stats.length > 0 ? (
        <section aria-labelledby="fuel-buses" className="grid min-w-0 gap-3">
          <h2 id="fuel-buses" className="text-lg font-bold">{t("busesTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("busesHint")}</p>
          {flagged > 0 ? (
            <p className="flex items-start gap-2 rounded-md border border-urgent/40 bg-urgent/10 p-3 text-sm font-semibold">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-urgent" />
              {t("flaggedCount", { count: flagged })}
            </p>
          ) : null}
          <ListSheet>
            {rows.map((s) => {
              const creep = creeps.get(s.busId);
              const pct = s.last?.flagged ? pctAbove(s.last.rate, s.last.usual) : null;
              return (
                <ListRow
                  key={s.busId}
                  href={`/fuel/${s.busId}`}
                  title={label(s)}
                  sub={
                    <>
                      {s.last ? (
                        <span className="num">
                          {t("lastFill", { date: formatEthiopianDate(s.last.day, locale, { withEra: false }), litres: s.last.litres, cost: formatBirr(s.last.cost, locale) })}
                        </span>
                      ) : (
                        <span>{t("noFills")}</span>
                      )}
                      {s.usualL100 !== null ? (
                        <span className="num">{t("usualL100", { rate: s.usualL100.toFixed(1) })}</span>
                      ) : s.usualPerDay !== null ? (
                        <span className="num">{t("usualPerDay", { rate: s.usualPerDay.toFixed(1) })}</span>
                      ) : null}
                      {pct !== null ? (
                        <span className="flex items-start gap-1.5 font-semibold text-urgent">
                          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                          {t("above", { pct })}
                        </span>
                      ) : null}
                      {creep ? (
                        <span className="flex items-start gap-1.5 font-semibold text-urgent">
                          <TrendingUp aria-hidden className="mt-0.5 size-4 shrink-0" />
                          {t("creepTitle", { pct: creep.pct })}
                        </span>
                      ) : null}
                    </>
                  }
                />
              );
            })}
          </ListSheet>
        </section>
      ) : null}
    </div>
  );
}
