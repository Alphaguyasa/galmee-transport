import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TrendingUp, TriangleAlert } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { fixFuelAction } from "@/actions/fuel";
import { ActionForm } from "@/components/transport/action-form";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { CREEP_BASE_DAYS, CREEP_DAYS, fuelCreep, judgeFills, weeklyLitres } from "@/lib/fuel";
import { formatBirr } from "@/lib/money";
import { listBusFills, listFuelStats } from "@/server/dal/fuel";
import { getSession } from "@/server/dal/session";

const WEEKS = 8;
/** Fills shown; more are read, so the oldest shown ones are judged fairly too. */
const SHOWN = 60;

/** One bus's fuel (owner and manager): litres per week and every fill against the bus's own usual. */
export default async function BusFuelPage({ params }: { params: Promise<{ bus: string }> }) {
  const { bus } = await params;
  if (!z.string().uuid().safeParse(bus).success) notFound();
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/fuel");
  const [stats, read, t, locale] = await Promise.all([listFuelStats(), listBusFills(bus), getTranslations("fuel"), getLocale() as Promise<Locale>]);
  const stat = stats.find((s) => s.busId === bus);
  if (!stat) notFound();
  const today = addisToday();
  const fills = judgeFills(read).slice(0, SHOWN);
  const weeks = weeklyLitres(read, today, WEEKS);
  const creep = fuelCreep(read, today);
  const most = Math.max(...weeks, 1);

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href="/fuel" className="text-sm text-primary underline-offset-4 hover:underline">{t("back")}</Link>
        <h1 className="text-2xl font-bold break-words">{stat.name ? `${stat.name} · ${stat.plate}` : stat.plate}</h1>
      </div>
      <Link href={`/fuel?bus=${bus}`} className={buttonVariants({ size: "lg" })}>{t("newTitle")}</Link>

      {fills.length === 0 ? (
        <p className="text-muted-foreground">{t("noFills")}</p>
      ) : (
        <>
          {creep ? (
            <section aria-labelledby="fuel-creep" className="grid gap-1 rounded-md border border-urgent/40 bg-urgent/10 p-3 text-sm">
              <h2 id="fuel-creep" className="flex items-start gap-2 text-base font-semibold">
                <TrendingUp aria-hidden className="mt-0.5 size-5 shrink-0 text-urgent" />
                {t("creepTitle", { pct: creep.pct })}
              </h2>
              <p className="num">{t("creepRates", { now: creep.now.toFixed(1), before: creep.before.toFixed(1), days: CREEP_DAYS, base: CREEP_BASE_DAYS })}</p>
              <p className="num font-semibold">{t("creepCost", { litres: creep.litres, cost: formatBirr(creep.cost, locale) })}</p>
              <p>{t("creepWhy")}</p>
            </section>
          ) : null}
          <section aria-labelledby="fuel-weeks" className="grid gap-2 rounded-md border bg-card p-3">
            <h2 id="fuel-weeks" className="font-semibold">{t("weeksTitle", { weeks: WEEKS })}</h2>
            <ol className="grid grid-cols-8 gap-2">
              {weeks.map((l, i) => {
                // Drawn as SVG: the page's security policy allows no inline styles.
                const h = Math.max(1, Math.round((l / most) * 40));
                return (
                  <li key={i} className="grid min-w-0 text-center">
                    <span className="num text-xs text-muted-foreground">
                      <span className="sr-only">{i === WEEKS - 1 ? t("thisWeek") : t("weeksAgo", { n: WEEKS - 1 - i })}: </span>
                      {Math.round(l)}
                    </span>
                    <svg viewBox="0 0 20 40" preserveAspectRatio="none" className={i === WEEKS - 1 ? "h-20 w-full text-primary" : "h-20 w-full text-primary/40"} aria-hidden>
                      <rect x="0" y={40 - h} width="20" height={h} fill="currentColor" />
                    </svg>
                  </li>
                );
              })}
            </ol>
            <p className="flex justify-between text-xs text-muted-foreground" aria-hidden>
              <span>{t("weeksAgo", { n: WEEKS - 1 })}</span>
              <span>{t("thisWeek")}</span>
            </p>
          </section>

          <section aria-labelledby="fuel-fills" className="grid gap-2">
            <h2 id="fuel-fills" className="text-lg font-bold">{t("fillsTitle")}</h2>
            <ul className="grid">
              {fills.map((f) => (
                <li key={f.id} className="grid gap-0.5 border-b py-3 text-sm">
                  <span className="num flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-semibold">{formatEthiopianDate(f.day, locale, { withEra: false })}</span>
                    <span className="font-semibold">{t("fill", { litres: f.litres, cost: formatBirr(f.cost, locale) })}</span>
                  </span>
                  <span className="num text-muted-foreground">
                    {[
                      f.litresPer100 !== null ? t("rateL100", { rate: f.litresPer100.toFixed(1) }) : f.rate !== null ? t("ratePerDay", { rate: f.rate.toFixed(1) }) : null,
                      f.km !== null ? t("km", { km: f.km.toLocaleString("en-US") }) : null,
                      f.birrPerKm !== null ? t("birrPerKm", { amount: formatBirr(f.birrPerKm, locale) }) : null,
                      f.odoKm !== null ? t("odoAt", { km: f.odoKm.toLocaleString("en-US") }) : null,
                      f.station,
                    ].filter(Boolean).join(" · ")}
                  </span>
                  {f.note ? <span className="break-words">{f.note}</span> : null}
                  {f.flagged && f.abovePct !== null ? (
                    <span className="flex items-start gap-1.5 font-semibold text-urgent">
                      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {t("above", { pct: f.abovePct })}
                    </span>
                  ) : null}
                  {addisToday(new Date(f.createdAt)) === today ? (
                    <details>
                      <summary className="inline-flex min-h-10 cursor-pointer items-center underline underline-offset-4">{t("fix")}</summary>
                      <ActionForm action={fixFuelAction} submitLabel={t("fixSave")} doneLabel={t("fixed")} variant="outline" className="grid gap-3 py-2 md:max-w-md">
                        <input type="hidden" name="fill" value={f.id} />
                        <div className="grid grid-cols-2 gap-3">
                          <FixField id={`l-${f.id}`} name="litres" label={t("litres")} value={String(f.litres)} />
                          <FixField id={`c-${f.id}`} name="cost" label={t("cost")} value={String(f.cost)} />
                        </div>
                        <FixField id={`o-${f.id}`} name="odo" label={t("odo")} value={f.odoKm === null ? "" : String(f.odoKm)} optional />
                        <FixField id={`s-${f.id}`} name="station" label={t("station")} value={f.station ?? ""} optional text />
                        <FixField id={`n-${f.id}`} name="note" label={t("note")} value={f.note ?? ""} optional text />
                      </ActionForm>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function FixField({ id, name, label, value, optional = false, text = false }: { id: string; name: string; label: string; value: string; optional?: boolean; text?: boolean }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} defaultValue={value} required={!optional} inputMode={text ? undefined : "decimal"} maxLength={text ? (name === "note" ? 120 : 60) : 12} autoComplete="off" className={text ? undefined : "num"} />
    </div>
  );
}
