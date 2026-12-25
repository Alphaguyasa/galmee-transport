import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, MessageSquareText, Package, Printer, Tag } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { collectParcelAction, setParcelStatusAction } from "@/actions/transport";
import { fixParcelAction } from "@/actions/corrections";
import { ActionForm } from "@/components/transport/action-form";
import { selectClass } from "@/components/transport/fields";
import { CorrectionLog } from "@/components/transport/correction-log";
import { ParcelPhoto } from "@/components/transport/parcel-photo";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addDays, addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { formatBirr } from "@/lib/money";
import { mayTakePhoto } from "@/lib/parcel-photo";
import { getPaperLocale } from "@/lib/paper-locale";
import { smsHref } from "@/lib/share-links";
import { cn } from "@/lib/utils";
import { listCorrections } from "@/server/dal/corrections";
import { getSession } from "@/server/dal/session";
import { getParcel, listBoard, parcelPhotoUrl } from "@/server/dal/transport";

/**
 * One parcel from the counter to the receiver: what it looked like when it was handed in, where it is, and the next
 * step. The photo stands above "hand it over", so whoever gives it out compares the two first.
 */
export default async function ParcelPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const [{ id }, { new: isNew }] = await Promise.all([params, searchParams]);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const paperLocale = await getPaperLocale();
  const [p, { profile, tenant }, t, tList, tStatus, tMethods, tWaybill, tArrive, locale] = await Promise.all([
    getParcel(id), getSession(), getTranslations("parcelPage"), getTranslations("parcels"), getTranslations("parcelStatus"), getTranslations("methods"),
    getTranslations("waybill"), getTranslations({ locale: paperLocale, namespace: "parcelArrived" }), getLocale() as Promise<Locale>,
  ]);
  if (!p) notFound();
  const canManage = profile.role !== "staff";
  const today = addisToday();
  const [url, boards] = await Promise.all([
    parcelPhotoUrl(p.photoPath),
    p.status === "received" ? Promise.all([listBoard(today), listBoard(addDays(today, 1))]) : Promise.resolve([]),
  ]);
  // Null: this database cannot correct parcels yet.
  const [corrections, tCorrect] = await Promise.all([listCorrections("parcel", [p.id]).catch(() => null), getTranslations("correct")]);
  const mayFix = corrections !== null && (p.status === "received" || (canManage && (p.status === "loaded" || p.status === "arrived")));
  const departures = boards.flat().filter((d) => d.routeId === p.routeId && (d.status === "scheduled" || d.status === "boarding"));
  const when = (at: string) => `${formatEthiopianDate(addisDay(new Date(at)), locale, { withEra: false })}, ${addisTime(at)}`;
  const steps = [
    { label: tStatus("received"), at: p.soldAt, by: p.receivedBy },
    { label: tStatus("loaded"), at: p.loadedAt, by: p.bus },
    { label: tStatus("arrived"), at: p.arrivedAt, by: null },
    { label: tStatus("collected"), at: p.collectedAt, by: p.collectedTo ? (p.collectedBy ? t("tookGave", { name: p.collectedTo, by: p.collectedBy }) : p.collectedTo) : null },
    { label: tStatus("cancelled"), at: p.cancelledAt, by: null },
  ].filter((s) => s.at);

  return (
    <div className="grid grid-cols-1 gap-6">
      <Link href="/parcels" className="inline-flex min-h-11 items-center gap-1 justify-self-start underline underline-offset-4">
        <ChevronLeft aria-hidden className="size-4" />
        {tList("title")}
      </Link>
      {isNew === "1" && p.status === "received" ? (
        <p role="status" className="rounded-md bg-band p-3 text-sm md:max-w-md">
          {t("new")}
        </p>
      ) : null}
      <header className="grid gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2 md:max-w-md">
          <h1 className="num text-2xl font-bold">{tList("waybill", { no: p.waybillNo })}</h1>
          <span className="font-semibold">{tStatus(p.status)}</span>
        </div>
        <p className="font-semibold">
          {p.origin} → {p.destination}
        </p>
        <p className="break-words">
          {p.description}
          {p.weight ? ` · ${tWaybill("kg", { kg: p.weight })}` : ""}
        </p>
        <p className="num text-sm">
          {formatBirr(p.fee, locale)} · {tMethods(p.method)}
        </p>
      </header>

      <dl className="grid gap-3 rounded-md border bg-card p-4 md:max-w-md">
        {(
          [
            [t("sender"), p.senderName, p.senderPhone],
            [t("receiver"), p.receiverName, p.receiverPhone],
          ] as const
        ).map(([label, name, phone]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right break-words">
              {name}
              {phone ? (
                <a href={`tel:${phone}`} className="num ml-2 inline-flex min-h-8 items-center underline underline-offset-4">
                  {phone}
                </a>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {mayFix ? (
        <details className="rounded-md border bg-card px-4 md:max-w-md">
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{tCorrect("parcel")}</summary>
          <ActionForm key={[p.senderName, p.senderPhone, p.receiverName, p.receiverPhone, p.description, p.weight].join("|")} action={fixParcelAction} submitLabel={tCorrect("save")} className="grid gap-3 pb-4">
            <input type="hidden" name="parcel" value={p.id} />
            {(
              [
                ["receiverPhone", "receiver_phone", p.receiverPhone, { type: "tel", inputMode: "tel", required: true }],
                ["receiverName", "receiver_name", p.receiverName, { required: true, minLength: 2, maxLength: 120 }],
                ["senderPhone", "sender_phone", p.senderPhone ?? "", { type: "tel", inputMode: "tel" }],
                ["senderName", "sender_name", p.senderName, { required: true, minLength: 2, maxLength: 120 }],
                ["description", "description", p.description, { required: true, minLength: 2, maxLength: 300 }],
                ["weight", "weight_kg", p.weight ?? "", { inputMode: "decimal" }],
              ] as const
            ).map(([name, field, value, rules]) => (
              <div key={name} className="grid gap-2">
                <Label htmlFor={`fix-${name}`}>{tCorrect(`field.${field}`)}</Label>
                <Input id={`fix-${name}`} name={name} defaultValue={value} autoComplete="off" {...rules} />
              </div>
            ))}
            <p className="text-sm text-muted-foreground">{tCorrect("parcelHint")}</p>
          </ActionForm>
        </details>
      ) : null}

      <ParcelPhoto parcelId={p.id} tenantId={tenant.id} waybillNo={p.waybillNo} hasPhoto={p.photoPath !== null} url={url} mayTake={mayTakePhoto(p, canManage)} />

      <section aria-labelledby="next-title" className="grid gap-3 md:max-w-md">
        <h2 id="next-title" className="text-xl font-bold">{t("next")}</h2>
        {p.status === "received" ? (
          departures.length > 0 ? (
            <ActionForm action={setParcelStatusAction} submitLabel={tList("load")}>
              <input type="hidden" name="parcel" value={p.id} />
              <input type="hidden" name="status" value="loaded" />
              <select name="departure" aria-label={tList("chooseDeparture")} className={selectClass}>
                {departures.map((d) => (
                  <option key={d.id} value={d.id}>
                    {addisTime(d.departsAt)} · {d.vehicle}
                  </option>
                ))}
              </select>
            </ActionForm>
          ) : (
            <p className="text-sm text-muted-foreground">{tList("noDeparture")}</p>
          )
        ) : null}
        {p.status === "loaded" ? (
          <ActionForm action={setParcelStatusAction} submitLabel={tList("arrived")}>
            <input type="hidden" name="parcel" value={p.id} />
            <input type="hidden" name="status" value="arrived" />
          </ActionForm>
        ) : null}
        {p.status === "arrived" ? (
          <>
            <ActionForm action={collectParcelAction} submitLabel={t("handOver")} className="grid gap-3 rounded-md border bg-card p-4">
              <input type="hidden" name="parcel" value={p.id} />
              <p className="text-sm text-muted-foreground">{p.photoPath ? t("compare") : t("compareNoPhoto")}</p>
              <div className="grid gap-2">
                <Label htmlFor="collected-to">{t("whoTakes")}</Label>
                <Input id="collected-to" name="to" required minLength={2} maxLength={120} defaultValue={p.receiverName} autoComplete="off" />
              </div>
            </ActionForm>
            <a
              href={smsHref(p.receiverPhone, tArrive("text", { office: tenant.name, name: p.receiverName, no: p.waybillNo, from: p.origin, to: p.destination }))}
              className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
            >
              <MessageSquareText aria-hidden />
              {tArrive("button")}
            </a>
          </>
        ) : null}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
          <Link href={`/parcels/${p.id}/waybill`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
            <Printer aria-hidden />
            {tWaybill("printLink")}
          </Link>
          <Link href={`/parcels/${p.id}/label`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
            <Tag aria-hidden />
            {tWaybill("labelLink")}
          </Link>
        </div>
        {canManage && (p.status === "received" || p.status === "loaded") ? (
          <details>
            <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">{tList("cancel")}</summary>
            <ActionForm action={setParcelStatusAction} submitLabel={t("cancelConfirm")} variant="destructive" className="grid gap-2 pt-2">
              <input type="hidden" name="parcel" value={p.id} />
              <input type="hidden" name="status" value="cancelled" />
            </ActionForm>
          </details>
        ) : null}
        {isNew === "1" ? (
          <Link href="/parcels#register" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            <Package aria-hidden />
            {t("another")}
          </Link>
        ) : null}
      </section>

      <section aria-labelledby="way-title" className="grid gap-2 md:max-w-md">
        <h2 id="way-title" className="text-xl font-bold">{t("way")}</h2>
        <ol className="divide-y rounded-md border bg-card">
          {steps.map((s) => (
            <li key={s.label} className="grid gap-0.5 p-3">
              <span className="font-semibold">{s.label}</span>
              <span className="num text-sm break-words text-muted-foreground">
                {when(s.at!)}
                {s.by ? ` · ${s.by}` : ""}
              </span>
            </li>
          ))}
        </ol>
      </section>
      <CorrectionLog corrections={corrections ?? []} />
    </div>
  );
}
