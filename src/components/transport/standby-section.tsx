import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { refundStandbyAction, seatStandbyAction, sellStandbyAction } from "@/actions/boarding";
import { NameSuggest } from "@/components/transport/name-suggest";
import { ActionForm } from "@/components/transport/action-form";
import { SelectField } from "@/components/transport/fields";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addisTime, addisToday } from "@/lib/day";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { StandbyDTO } from "@/server/dal/standby";
import { METHODS } from "@/server/validation";

/**
 * The line for a full departure: sell a numbered place, seat the first in line when a seat comes free, and give the
 * money back to whoever is still waiting when the bus has left.
 */
export async function StandbySection({
  departure,
  waiting,
  freeSeats,
  taking,
  canManage,
  userId,
}: {
  departure: string;
  waiting: StandbyDTO[];
  freeSeats: number[];
  /** Still scheduled or boarding. */
  taking: boolean;
  canManage: boolean;
  userId: string | null;
}) {
  if (waiting.length === 0 && (!taking || freeSeats.length > 0)) return null;
  const [t, tMethods, tTicket, locale] = await Promise.all([getTranslations("standby"), getTranslations("methods"), getTranslations("ticket"), getLocale() as Promise<Locale>]);
  const first = waiting[0];

  return (
    <section aria-labelledby="standby-title" className="grid min-w-0 grid-cols-1 gap-3 rounded-md border bg-card p-3">
      <h2 id="standby-title" className="text-lg font-bold">{waiting.length > 0 ? t("titleCount", { count: waiting.length }) : t("title")}</h2>

      {first && taking && freeSeats.length > 0 ? (
        <div className="grid grid-cols-1 gap-2 rounded-md border border-warning/50 bg-warning/10 p-3">
          <p className="font-semibold">{t("seatFree", { number: first.number, name: first.name ?? t("noName") })}</p>
          <ActionForm action={seatStandbyAction} submitLabel={t("giveSeat", { number: first.number })} className="grid gap-3">
            <input type="hidden" name="departure" value={departure} />
            <SelectField name="seat" label={t("seat")} options={freeSeats.map((s) => ({ value: String(s), label: t("seatNo", { seat: s }) }))} />
          </ActionForm>
        </div>
      ) : null}

      {waiting.length > 0 && !taking ? <p className="rounded-md border border-urgent/40 bg-urgent/10 p-3 text-sm font-semibold">{t("giveBack")}</p> : null}

      {waiting.length > 0 ? (
        <ol className="grid">
          {waiting.map((w) => (
            <li key={w.id} className="grid gap-1 border-t py-3">
              <div className="num flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{t("place", { number: w.number })}</span>
                <span>{formatBirr(w.fare, locale)} · {tMethods(w.method)}</span>
              </div>
              <p className="num text-sm text-muted-foreground">{[w.name, w.phone, addisTime(w.soldAt)].filter(Boolean).join(" · ")}</p>
              <div className="flex flex-wrap items-start gap-x-4">
                {taking ? (
                  <Link href={`/departures/${departure}/standby?place=${w.number}`} className="inline-flex min-h-10 items-center text-sm text-primary underline underline-offset-4">
                    {tTicket("printLink")}
                  </Link>
                ) : null}
                {canManage || (w.soldBy === userId && w.soldDay === addisToday()) ? (
                  <details className="min-w-0 flex-1" open={!taking}>
                    <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm underline underline-offset-4">{t("refund")}</summary>
                    <ActionForm action={refundStandbyAction} submitLabel={t("refundConfirm", { amount: formatBirr(w.fare, locale) })} variant="outline" className="grid gap-2 py-2">
                      <input type="hidden" name="departure" value={departure} />
                      <input type="hidden" name="standby" value={w.id} />
                      <Input name="reason" required minLength={2} maxLength={300} defaultValue={taking ? "" : t("reasonLeft")} placeholder={t("reason")} aria-label={t("reason")} />
                    </ActionForm>
                  </details>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      {taking && freeSeats.length === 0 ? (
        <details open={waiting.length === 0}>
          <summary className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 w-full cursor-pointer py-2 whitespace-normal")}>{t("sellTitle")}</summary>
          <p className="pt-3 text-sm text-muted-foreground">{t("sellHint")}</p>
          <ActionForm key={waiting.length} action={sellStandbyAction} submitLabel={t("sell")} className="grid gap-3 pt-3">
            <input type="hidden" name="departure" value={departure} />
            <div className="grid gap-2">
              <Label htmlFor="standby-phone">{t("phone")}</Label>
              <Input id="standby-phone" name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="0911 234 567" />
              <NameSuggest phoneId="standby-phone" nameId="standby-name" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="standby-name">{t("name")}</Label>
              <Input id="standby-name" name="name" maxLength={120} autoComplete="off" />
            </div>
            <SelectField name="method" label={t("method")} defaultValue="cash" options={METHODS.map((m) => ({ value: m, label: tMethods(m) }))} />
          </ActionForm>
        </details>
      ) : null}
    </section>
  );
}
