import { getLocale, getTranslations } from "next-intl/server";
import { addCostAction, strikeOutCostAction } from "@/actions/costs";
import { ActionForm } from "@/components/transport/action-form";
import { CostDay } from "@/components/transport/cost-day";
import { SelectField } from "@/components/transport/fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { COST_KINDS, costTotals, PAID_FROM } from "@/lib/trip-costs";
import type { CostDTO } from "@/server/dal/costs";

/** The costs of one trip or one day, what they come to, and the form for the next one. */
export async function CostSection({
  costs,
  departure,
  vehicles,
  day,
  canManage,
}: {
  costs: CostDTO[];
  /** Costs of this trip; without it the bus is chosen in the form. */
  departure?: string;
  vehicles?: { value: string; label: string }[];
  /** The day being counted; without it the form asks for today or yesterday. */
  day?: string;
  canManage: boolean;
}) {
  const [t, locale] = await Promise.all([getTranslations("costs"), getLocale() as Promise<Locale>]);
  const totals = costTotals(costs);
  const canAdd = Boolean(departure) || Boolean(vehicles?.length);

  return (
    <div className="grid grid-cols-1 gap-4">
      {costs.length === 0 ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : (
        <>
          <dl className="num grid grid-cols-2 gap-3 rounded-md border bg-card p-3">
            <div><dt className="text-sm text-muted-foreground">{t("totalOnboard")}</dt><dd className="text-xl font-bold">{formatBirr(totals.onboard, locale)}</dd></div>
            <div><dt className="text-sm text-muted-foreground">{t("totalOffice")}</dt><dd className="text-xl font-bold">{formatBirr(totals.office, locale)}</dd></div>
          </dl>
          <ul className="divide-y rounded-md border bg-card">
            {costs.map((c) => (
              <li key={c.id} className="grid gap-1 p-3">
                <span className={`flex items-baseline justify-between gap-3 ${c.struckOut ? "text-muted-foreground line-through" : ""}`}>
                  <span className="min-w-0 break-words font-semibold">{t(`kinds.${c.kind}`)}</span>
                  <span className="num shrink-0 font-semibold">{formatBirr(c.amount, locale)}</span>
                </span>
                <span className="num text-sm break-words text-muted-foreground">
                  {[departure ? null : c.bus, t(c.paidFrom === "onboard" ? "totalOnboard" : "totalOffice"), c.note, `${formatEthiopianDate(c.day, locale, { withEra: false })}, ${addisTime(c.at)}`, c.by].filter(Boolean).join(" · ")}
                </span>
                {c.struckOut ? <span className="text-sm break-words">{t("struck", { reason: c.why ?? "" })}</span> : null}
                {canManage && !c.struckOut ? (
                  <details>
                    <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm underline underline-offset-4">{t("strike")}</summary>
                    <ActionForm action={strikeOutCostAction} submitLabel={t("strikeConfirm")} variant="destructive" className="grid gap-3 py-2">
                      <input type="hidden" name="cost" value={c.id} />
                      <div className="grid gap-2">
                        <Label htmlFor={`why-${c.id}`}>{t("reason")}</Label>
                        <Input id={`why-${c.id}`} name="reason" required minLength={2} maxLength={200} placeholder={t("reasonPlaceholder")} autoComplete="off" />
                      </div>
                    </ActionForm>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
      {canAdd ? (
        <details open={Boolean(departure)} className="rounded-md border bg-card p-4">
          <summary className="flex min-h-10 cursor-pointer items-center font-semibold">{t("add")}</summary>
          <ActionForm action={addCostAction} offline="cost" submitLabel={t("save")} doneLabel={t("saved")} className="grid gap-4 pt-2">
            {departure ? <input type="hidden" name="departure" value={departure} /> : <SelectField name="vehicle" label={t("bus")} options={vehicles ?? []} />}
            {day ? <input type="hidden" name="day" value={day} /> : <CostDay initial={addisToday()} legend={t("when")} labels={[t("today"), t("yesterday")]} />}
            <SelectField name="kind" label={t("kind")} options={COST_KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }))} />
            <div className="grid gap-2">
              <Label htmlFor="cost-amount">{t("amount")}</Label>
              <Input id="cost-amount" name="amount" inputMode="decimal" required autoComplete="off" className="num" />
            </div>
            <fieldset className="grid gap-1">
              <legend className="mb-2 text-sm font-medium">{t("paidFrom")}</legend>
              {PAID_FROM.map((from, i) => (
                <label key={from} className="flex min-h-11 items-center gap-2">
                  <input type="radio" name="paidFrom" value={from} defaultChecked={i === 0} className="size-5 shrink-0 accent-primary" />
                  {t(`from.${from}`)}
                </label>
              ))}
              <p className="text-sm text-muted-foreground">{t("fromHint")}</p>
            </fieldset>
            <div className="grid gap-2">
              <Label htmlFor="cost-note">{t("note")}</Label>
              <Input id="cost-note" name="note" maxLength={200} autoComplete="off" />
            </div>
            <p className="text-sm text-muted-foreground">{t("fuelHint")}</p>
          </ActionForm>
        </details>
      ) : null}
    </div>
  );
}
