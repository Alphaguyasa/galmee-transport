import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FileText, Printer } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { payCharterAction, saveCharterAction, setCharterStatusAction, takeBackCharterPaymentAction } from "@/actions/charters";
import { ActionForm } from "@/components/transport/action-form";
import { CharterBadge } from "@/components/transport/charter-badge";
import { CharterFields } from "@/components/transport/charter-fields";
import { SelectField } from "@/components/transport/fields";
import { MessageShare } from "@/components/transport/message-share";
import { PaperLang } from "@/components/transport/paper-lang";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { saidTime } from "@/lib/galmee/phone-messages";
import { proformaStrings } from "@/lib/galmee/proforma";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { cn } from "@/lib/utils";
import { getCharter } from "@/server/dal/charters";
import { getSession } from "@/server/dal/session";
import { listSetup } from "@/server/dal/transport";
import { METHODS } from "@/server/validation";

const box = "rounded-md border bg-card p-3";
const summary = "flex min-h-10 cursor-pointer items-center font-semibold";

/** One hire: when, where, which bus, the money, and the next step. */
export default async function CharterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const { profile, tenant } = await getSession();
  if (profile.role === "staff") redirect("/");
  const paperLocale = await getPaperLocale();
  const [found, setup, t, tMethods, locale, tText, tTextStatus] = await Promise.all([
    getCharter(id), listSetup(), getTranslations("charters"), getTranslations("methods"), getLocale() as Promise<Locale>,
    getTranslations({ locale: paperLocale, namespace: "charters" }), getTranslations({ locale: paperLocale, namespace: "charterStatus" }),
  ]);
  if (!found) notFound();
  const { charter: c, payments } = found;
  const birr = (n: number) => formatBirr(n, locale);
  const when = (at: string) => `${formatEthiopianDate(addisDay(new Date(at)), locale, { withEra: false })}, ${addisTime(at)}`;
  const open = c.status === "quote" || c.status === "confirmed";
  // What the customer reads, in the customer's language.
  const textBirr = (n: number) => formatBirr(n, paperLocale);
  const textWhen = (at: string) => `${formatEthiopianDate(addisDay(new Date(at)), paperLocale, { withEra: false })}, ${saidTime(addisTime(at), paperLocale)}`;
  const message = [
    `${tenant.name} · ${tText("paperTitle", { no: c.number })} (${tTextStatus(c.status)})`,
    `${c.pickup} → ${c.destination}`,
    `${tText("from")}: ${textWhen(c.startsAt)}`,
    `${tText("until")}: ${textWhen(c.endsAt)}`,
    ...(c.vehicle ? [`${tText("bus")}: ${c.vehicle}`] : []),
    `${tText("price")}: ${textBirr(c.price)}`,
    ...(c.paid > 0 ? [`${tText("paid")}: ${textBirr(c.paid)}`, `${tText("balance")}: ${textBirr(c.balance)}`] : []),
  ].join("\n");
  return (
    <div className="grid gap-5 md:max-w-md">
      <Link href="/charters" className="inline-flex min-h-11 items-center justify-self-start text-sm text-primary underline underline-offset-4">
        {t("back")}
      </Link>
      <header className="grid gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="min-w-0 text-2xl font-bold break-words">{c.name}</h1>
          <CharterBadge status={c.status} />
        </div>
        <p className="num text-sm text-muted-foreground">{t("paperTitle", { no: c.number })}</p>
        <a href={`tel:${c.phone}`} className="num inline-flex min-h-8 items-center justify-self-start underline underline-offset-4">
          {c.phone}
        </a>
        <p className="font-semibold break-words">
          {c.pickup} → {c.destination}
        </p>
        <p className="num">
          {when(c.startsAt)} – {when(c.endsAt)}
        </p>
        <p className="break-words">{[c.vehicle ?? t("noBus"), c.driver].filter(Boolean).join(" · ")}</p>
        {c.note ? <p className="text-sm break-words text-muted-foreground">{c.note}</p> : null}
        {c.cancelReason ? <p className="text-sm break-words">{t("cancelledBecause", { reason: c.cancelReason })}</p> : null}
      </header>

      <dl className="num grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border bg-card p-4">
        <dt className="text-muted-foreground">{t("price")}</dt>
        <dd className="text-right">{birr(c.price)}</dd>
        <dt className="text-muted-foreground">{t("paid")}</dt>
        <dd className="text-right">{birr(c.paid)}</dd>
        <dt className="font-semibold">{t("balance")}</dt>
        <dd className={`text-right text-lg font-bold ${c.balance > 0 && c.status !== "quote" && c.status !== "cancelled" ? "text-urgent" : ""}`}>{birr(c.balance)}</dd>
      </dl>

      {open ? (
        <div className="grid gap-3">
          {c.status === "quote" && !c.vehicleId ? (
            <p className="rounded-md bg-band p-3 text-sm">{t("busFirst")}</p>
          ) : c.status === "quote" ? (
            <ActionForm action={setCharterStatusAction} submitLabel={t("confirm")} className="grid gap-2">
              <input type="hidden" name="charter" value={c.id} />
              <input type="hidden" name="status" value="confirmed" />
              <p className="text-sm text-muted-foreground">{t("confirmHint")}</p>
            </ActionForm>
          ) : (
            <ActionForm action={setCharterStatusAction} submitLabel={t("finish")} className="grid gap-2">
              <input type="hidden" name="charter" value={c.id} />
              <input type="hidden" name="status" value="done" />
            </ActionForm>
          )}
          <details className={box}>
            <summary className={summary}>{t("change")}</summary>
            <ActionForm key={JSON.stringify(c)} action={saveCharterAction} submitLabel={t("saveChange")} doneLabel={t("saved")} className="grid gap-3 pt-2">
              <CharterFields charter={c} setup={setup} today={addisToday()} />
            </ActionForm>
          </details>
        </div>
      ) : null}

      <section aria-labelledby="money-title" className="grid gap-3">
        <h2 id="money-title" className="text-xl font-bold">{t("payments")}</h2>
        {payments.length === 0 ? (
          <p className="text-muted-foreground">{t("noPayments")}</p>
        ) : (
          <ul className="divide-y rounded-md border bg-card">
            {payments.map((p) => (
              <li key={p.id} className="grid gap-1 p-3">
                <span className="num flex justify-between gap-3">
                  <span className="min-w-0 text-sm text-muted-foreground">
                    {p.isReversal ? `${t("takenBack")} · ` : ""}
                    {tMethods(p.method)} · {when(p.at)}
                  </span>
                  <span className={`shrink-0 font-semibold ${p.takenBack ? "line-through" : ""}`}>
                    {p.isReversal ? "− " : ""}
                    {birr(Math.abs(p.amount))}
                  </span>
                </span>
                {p.takenBack ? <span className="text-sm break-words">{t("takenBackWhy", { reason: p.takenBack })}</span> : null}
                {!p.isReversal && !p.takenBack ? (
                  <details>
                    <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm underline underline-offset-4">{t("takeBack")}</summary>
                    <ActionForm action={takeBackCharterPaymentAction} submitLabel={t("takeBackConfirm")} variant="destructive" className="grid gap-3 py-2">
                      <input type="hidden" name="payment" value={p.id} />
                      <div className="grid gap-2">
                        <Label htmlFor={`why-${p.id}`}>{t("reason")}</Label>
                        <Input id={`why-${p.id}`} name="reason" required minLength={3} maxLength={200} placeholder={t("takeBackPlaceholder")} autoComplete="off" />
                      </div>
                    </ActionForm>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {c.status !== "cancelled" && c.balance > 0 ? (
          <ActionForm key={c.paid} action={payCharterAction} submitLabel={t("pay")} className={`grid gap-3 ${box} p-4`}>
            <input type="hidden" name="charter" value={c.id} />
            <div className="grid grid-cols-2 gap-3">
              <div className="grid content-start gap-2">
                <Label htmlFor="amount">{t("amount")}</Label>
                <Input id="amount" name="amount" inputMode="decimal" required defaultValue={c.status === "done" ? c.balance : ""} autoComplete="off" />
              </div>
              <SelectField name="method" label={t("method")} defaultValue="cash" options={METHODS.map((m) => ({ value: m, label: tMethods(m) }))} />
            </div>
          </ActionForm>
        ) : null}
      </section>

      <Link href={`/charters/${c.id}/paper`} className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
        <Printer aria-hidden />
        {t("paper")}
      </Link>
      {open ? (
        <Link href={`/charters/proforma?charter=${c.id}`} prefetch={false} className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
          <FileText aria-hidden />
          {proformaStrings(locale).title}
        </Link>
      ) : null}
      <section aria-labelledby="tell-title" className="grid gap-2">
        <h2 id="tell-title" className="text-xl font-bold">{t("tell")}</h2>
        <PaperLang lang={paperLocale} />
        <MessageShare text={message} phone={c.phone} />
      </section>

      {open ? (
        <details>
          <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">{t("cancel")}</summary>
          {c.paid > 0 ? (
            <p className="py-2 text-sm">{t("cancelMoney", { amount: birr(c.paid) })}</p>
          ) : (
            <ActionForm action={setCharterStatusAction} submitLabel={t("cancelConfirm")} variant="destructive" className="grid gap-3 py-2">
              <input type="hidden" name="charter" value={c.id} />
              <input type="hidden" name="status" value="cancelled" />
              <div className="grid gap-2">
                <Label htmlFor="cancel-reason">{t("reason")}</Label>
                <Input id="cancel-reason" name="reason" required minLength={2} maxLength={200} autoComplete="off" />
              </div>
            </ActionForm>
          )}
        </details>
      ) : null}
    </div>
  );
}
