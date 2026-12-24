import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CircleAlert, CircleCheck, Clock, FileCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { addPaperAction, dropPaperAction, renewPaperAction } from "@/actions/papers";
import { EmptyState } from "@/components/galmee/empty-state";
import { StatusBadge } from "@/components/galmee/status-badge";
import { ActionForm } from "@/components/transport/action-form";
import { DateField, SelectField, selectClass } from "@/components/transport/fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addDays, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { daysLeft, PAPER_KINDS, paperState, withoutPapers } from "@/lib/papers";
import { listPapers } from "@/server/dal/papers";
import { getSession } from "@/server/dal/session";
import { listSetup } from "@/server/dal/transport";

const STATE = { expired: { tone: "urgent", icon: CircleAlert }, soon: { tone: "warn", icon: Clock }, ok: { tone: "ok", icon: CircleCheck } } as const;
/** How far ahead a paper can run out: a licence is given for several years. */
const YEARS_AHEAD = 6;

/** Insurance, inspection, permits and licences with the day they run out, the soonest first (owner and manager). */
export default async function PapersPage() {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const [papers, setup, t, tSetup, locale] = await Promise.all([listPapers(), listSetup(), getTranslations("papers"), getTranslations("setup"), getLocale() as Promise<Locale>]);
  if (papers === null) notFound();
  const today = addisToday();
  const buses = setup.vehicles.filter((v) => v.active).map((v) => ({ ...v, label: v.name ? `${v.name} · ${v.plate}` : v.plate }));
  const drivers = setup.drivers.filter((d) => d.active).map((d) => ({ ...d, label: d.name }));
  const missing = withoutPapers([...buses, ...drivers], papers);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href="/setup" className="inline-flex min-h-11 items-center justify-self-start text-sm text-primary underline underline-offset-4">{t("back")}</Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      {papers.length === 0 ? (
        <EmptyState icon={FileCheck} message={t("empty")} />
      ) : (
        <ul className="divide-y rounded-md border bg-card">
          {papers.map((p) => {
            const state = paperState(p.expiresOn, today);
            const left = daysLeft(p.expiresOn, today);
            return (
              <li key={p.id}>
                <details>
                  <summary className="grid cursor-pointer gap-1 p-3">
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="min-w-0 font-semibold break-words">{p.holderName}</span>
                      <StatusBadge tone={STATE[state].tone} icon={STATE[state].icon}>
                        {left < 0 ? t("over", { days: -left }) : left === 0 ? t("lastDay") : t("left", { days: left })}
                      </StatusBadge>
                    </span>
                    <span className="num text-sm break-words">{[p.kind === "other" ? p.label : t(`kind.${p.kind}`), p.number].filter(Boolean).join(" · ")}</span>
                    <span className="num flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-muted-foreground">
                      {t("until", { date: formatEthiopianDate(p.expiresOn, locale) })}
                      <span className="text-primary underline underline-offset-4">{t("renew")}</span>
                    </span>
                  </summary>
                  <div className="grid gap-3 border-t p-3">
                    <ActionForm key={`${p.expiresOn} ${p.number}`} action={renewPaperAction} submitLabel={t("save")} doneLabel={t("saved")}>
                      <input type="hidden" name="id" value={p.id} />
                      <DateField name="day" label={t("expires")} defaultValue={addDays(p.expiresOn, 365)} yearsAhead={YEARS_AHEAD} />
                      <p className="text-sm text-muted-foreground">{t("renewHint")}</p>
                      <div className="grid gap-2">
                        <Label htmlFor={`number-${p.id}`}>{t("number")}</Label>
                        <Input id={`number-${p.id}`} name="number" defaultValue={p.number ?? ""} maxLength={60} autoComplete="off" />
                      </div>
                    </ActionForm>
                    <ActionForm action={dropPaperAction} submitLabel={t("drop")} variant="outline">
                      <input type="hidden" name="id" value={p.id} />
                    </ActionForm>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      {missing.length > 0 && papers.length > 0 ? <p className="rounded-md bg-band p-3 text-sm break-words">{t("missing", { names: missing.map((m) => m.label).join(", ") })}</p> : null}

      <section className="grid gap-3" aria-labelledby="add-paper">
        <h2 id="add-paper" className="text-xl font-bold">{t("add")}</h2>
        {buses.length + drivers.length === 0 ? (
          <p className="text-muted-foreground">{t("needSetup")}</p>
        ) : (
          <ActionForm action={addPaperAction} submitLabel={t("save")} doneLabel={t("saved")}>
            <div className="grid gap-2">
              <Label htmlFor="holder">{t("holder")}</Label>
              <select id="holder" name="holder" className={selectClass}>
                <optgroup label={tSetup("vehicles")}>{buses.map((b) => <option key={b.id} value={`vehicle:${b.id}`}>{b.label}</option>)}</optgroup>
                <optgroup label={tSetup("drivers")}>{drivers.map((d) => <option key={d.id} value={`driver:${d.id}`}>{d.label}</option>)}</optgroup>
              </select>
            </div>
            <SelectField name="kind" label={t("paper")} options={PAPER_KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }))} />
            <div className="grid gap-2">
              <Label htmlFor="label">{t("label")}</Label>
              <Input id="label" name="label" maxLength={60} autoComplete="off" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="number">{t("number")}</Label>
              <Input id="number" name="number" maxLength={60} autoComplete="off" />
            </div>
            <DateField name="day" label={t("expires")} defaultValue={addDays(today, 365)} yearsAhead={YEARS_AHEAD} />
          </ActionForm>
        )}
      </section>
    </div>
  );
}
