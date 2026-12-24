import Link from "next/link";
import { MessageSquareText, PackageCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { registerParcelAction, setParcelStatusAction } from "@/actions/transport";
import { ActionForm } from "@/components/transport/action-form";
import { SelectField, selectClass } from "@/components/transport/fields";
import { NameSuggest } from "@/components/transport/name-suggest";
import { ParcelScan } from "@/components/transport/parcel-scan";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addDays, addisTime, addisToday, wholeDaysSince } from "@/lib/day";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getPaperLocale } from "@/lib/paper-locale";
import { smsHref } from "@/lib/share-links";
import { listBoard, listParcels, listSetup } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

const queryParam = z.string().trim().max(40);
/** An arrived parcel waiting longer than this many days is flagged. */
const WAIT_FLAG_DAYS = 3;

export default async function ParcelsPage({ searchParams }: { searchParams: Promise<{ q?: string; waiting?: string; all?: string }> }) {
  const { q, waiting, all } = await searchParams;
  const query = queryParam.safeParse(q ?? "").data ?? "";
  const waitingOnly = waiting === "1" && !query;
  const today = addisToday();
  const [t, tMethods, tStatus, tWaybill, { routes }, { parcels, more }, todayBoard, tomorrowBoard, { profile, tenant }, locale, tArrive, tWait, tMsg] = await Promise.all([
    getTranslations("parcels"), getTranslations("methods"), getTranslations("parcelStatus"), getTranslations("waybill"),
    listSetup(), listParcels(query, { waitingOnly, all: all === "1" }), listBoard(today), listBoard(addDays(today, 1)), getSession(), getLocale() as Promise<Locale>, getTranslations({ locale: await getPaperLocale(), namespace: "parcelArrived" }), getTranslations("parcelWaiting"), getTranslations("parcelMessages"),
  ]);
  const open = [...todayBoard, ...tomorrowBoard].filter((d) => d.status === "scheduled" || d.status === "boarding");
  const canManage = profile.role !== "staff";
  const daysWaiting = (at: string | null) => wholeDaysSince(at);

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <form action="/parcels" className="flex items-end gap-2">
        <div className="grid min-w-0 flex-1 gap-2">
          <Label htmlFor="q">{t("search")}</Label>
          <Input id="q" name="q" defaultValue={query} autoComplete="off" />
        </div>
        <Button type="submit" size="lg">{t("searchAction")}</Button>
      </form>
      <ParcelScan />

      {!query ? (
        <nav className="flex flex-wrap gap-2" aria-label={tWait("filter")}>
          <Link href="/parcels" aria-current={!waitingOnly ? "page" : undefined} className={cn(buttonVariants({ variant: waitingOnly ? "outline" : "default" }), waitingOnly && "bg-card")}>
            {tWait("all")}
          </Link>
          <Link href="/parcels?waiting=1" aria-current={waitingOnly ? "page" : undefined} className={cn(buttonVariants({ variant: waitingOnly ? "default" : "outline" }), !waitingOnly && "bg-card")}>
            {tWait("waiting")}
          </Link>
        </nav>
      ) : null}
      {waitingOnly && parcels.length > 0 ? (
        <Link href="/parcels/messages" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 justify-self-start bg-card whitespace-normal")}>
          <MessageSquareText aria-hidden />
          {tMsg("link")}
        </Link>
      ) : null}
      {waitingOnly && parcels.length > 0 ? <p className="text-sm text-muted-foreground">{tWait("hint", { count: parcels.length, days: WAIT_FLAG_DAYS })}</p> : null}

      {parcels.length === 0 ? (
        <p className="text-muted-foreground">{waitingOnly ? tWait("none") : query ? t("noMatch") : t("empty")}</p>
      ) : (
        <ul>
          {parcels.map((p) => {
            const options = open.filter((d) => d.routeId === p.routeId);
            return (
              <li key={p.id} className="grid gap-2 border-b py-3">
                <div className="num flex items-baseline justify-between gap-2">
                  <Link href={`/parcels/${p.id}`} className="inline-flex min-h-10 items-center font-bold underline underline-offset-4">{t("waybill", { no: p.waybillNo })}</Link>
                  <span className="text-sm font-semibold">{tStatus(p.status)}</span>
                </div>
                <p className="num text-sm">{p.origin} → {p.destination} · {formatBirr(p.fee, locale)}</p>
                <p className="text-sm">{p.description}</p>
                <p className="num text-sm text-muted-foreground">{p.senderName} → {p.receiverName} · {p.receiverPhone}</p>
                {p.status === "arrived" && daysWaiting(p.arrivedAt) !== null ? (
                  <p className={`text-sm ${(daysWaiting(p.arrivedAt) ?? 0) > WAIT_FLAG_DAYS ? "font-semibold text-urgent" : "text-muted-foreground"}`}>
                    {tWait("since", { days: daysWaiting(p.arrivedAt) ?? 0 })}
                  </p>
                ) : null}
                <span className="flex flex-wrap gap-x-5">
                  <Link href={`/parcels/${p.id}/waybill`} className="inline-flex min-h-10 items-center text-sm text-primary underline underline-offset-4">
                    {tWaybill("printLink")}
                  </Link>
                  <Link href={`/parcels/${p.id}/label`} className="inline-flex min-h-10 items-center text-sm text-primary underline underline-offset-4">
                    {tWaybill("labelLink")}
                  </Link>
                </span>
                {p.status === "received" ? (
                  options.length > 0 ? (
                    <ActionForm action={setParcelStatusAction} submitLabel={t("load")} variant="outline" className="grid grid-cols-[1fr_auto] items-end gap-2">
                      <input type="hidden" name="parcel" value={p.id} />
                      <input type="hidden" name="status" value="loaded" />
                      <select name="departure" aria-label={t("chooseDeparture")} className={selectClass}>
                        {options.map((d) => <option key={d.id} value={d.id}>{addisTime(d.departsAt)} · {d.vehicle}</option>)}
                      </select>
                    </ActionForm>
                  ) : <p className="text-sm text-muted-foreground">{t("noDeparture")}</p>
                ) : null}
                {p.status === "arrived" && p.receiverPhone ? (
                  <a
                    href={smsHref(p.receiverPhone, tArrive("text", { office: tenant.name, name: p.receiverName, no: p.waybillNo, from: p.origin, to: p.destination }))}
                    className={cn(buttonVariants({ variant: "outline" }), "justify-self-start")}
                  >
                    <MessageSquareText aria-hidden />
                    {tArrive("button")}
                  </a>
                ) : null}
                {p.status === "loaded" ? (
                  <ActionForm action={setParcelStatusAction} submitLabel={t("arrived")} variant="outline" className="grid gap-1">
                    <input type="hidden" name="parcel" value={p.id} />
                    <input type="hidden" name="status" value="arrived" />
                  </ActionForm>
                ) : null}
                {p.status === "arrived" ? (
                  <Link href={`/parcels/${p.id}#next-title`} className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
                    <PackageCheck aria-hidden />
                    {t("handOver")}
                  </Link>
                ) : null}
                {canManage && (p.status === "received" || p.status === "loaded") ? (
                  <ActionForm action={setParcelStatusAction} submitLabel={t("cancel")} variant="outline" className="grid gap-1">
                    <input type="hidden" name="parcel" value={p.id} />
                    <input type="hidden" name="status" value="cancelled" />
                  </ActionForm>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {more ? (
        <p className="text-sm text-muted-foreground">
          {tWait("firstOnly", { count: parcels.length })}{" "}
          <Link href={`/parcels?${new URLSearchParams({ ...(query ? { q: query } : {}), all: "1" })}`} prefetch={false} scroll={false} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">{tWait("showAll")}</Link>
        </p>
      ) : null}

      <section id="register" className="grid scroll-mt-20 gap-3">
        <h2 className="text-xl font-bold">{t("register")}</h2>
        {routes.length === 0 ? <p className="text-muted-foreground">{t("needRoutes")}</p> : (
          <ActionForm action={registerParcelAction} offline="parcel" submitLabel={t("registerAction")} doneLabel={t("registered")}>
            <SelectField name="route" label={t("route")} options={routes.filter((r) => r.active).map((r) => ({ value: r.id, label: `${r.origin} → ${r.destination}` }))} />
            <div className="grid gap-2"><Label htmlFor="senderPhone">{t("senderPhone")}</Label><Input id="senderPhone" name="senderPhone" type="tel" inputMode="tel" autoComplete="off" /><NameSuggest phoneId="senderPhone" nameId="senderName" /></div>
            <div className="grid gap-2"><Label htmlFor="senderName">{t("senderName")}</Label><Input id="senderName" name="senderName" required autoComplete="off" /></div>
            <div className="grid gap-2"><Label htmlFor="receiverPhone">{t("receiverPhone")}</Label><Input id="receiverPhone" name="receiverPhone" type="tel" inputMode="tel" required autoComplete="off" /><NameSuggest phoneId="receiverPhone" nameId="receiverName" /></div>
            <div className="grid gap-2"><Label htmlFor="receiverName">{t("receiverName")}</Label><Input id="receiverName" name="receiverName" required autoComplete="off" /></div>
            <div className="grid gap-2"><Label htmlFor="description">{t("description")}</Label><Input id="description" name="description" required autoComplete="off" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2"><Label htmlFor="weight">{t("weight")}</Label><Input id="weight" name="weight" inputMode="decimal" autoComplete="off" /></div>
              <div className="grid gap-2"><Label htmlFor="fee">{t("fee")}</Label><Input id="fee" name="fee" inputMode="decimal" required autoComplete="off" /></div>
            </div>
            <SelectField name="method" label={t("method")} defaultValue="cash" options={(["cash", "telebirr", "cbe_birr", "bank"] as const).map((m) => ({ value: m, label: tMethods(m) }))} />
          </ActionForm>
        )}
      </section>
    </div>
  );
}
