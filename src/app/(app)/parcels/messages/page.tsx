import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, PackageCheck } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PhoneMessages } from "@/components/galmee/phone-messages";
import { PaperLang } from "@/components/transport/paper-lang";
import type { Locale } from "@/i18n/config";
import { addisToday, wholeDaysSince } from "@/lib/day";
import type { PhoneMessage } from "@/lib/galmee/phone-messages";
import { getPaperLocale } from "@/lib/paper-locale";
import { getSession } from "@/server/dal/session";
import { listParcels, type ParcelDTO } from "@/server/dal/transport";

/** A second message is due when a parcel is still here after this many days. */
const REMIND_AFTER_DAYS = 3;

/** Every parcel that arrived and was not fetched yet: the receivers get a message from the office phone. */
export default async function ParcelMessagesPage() {
  const paperLocale = await getPaperLocale();
  const [{ parcels }, { tenant, userId }, t, tArrive, tParcels, locale, tText] = await Promise.all([
    listParcels("", { waitingOnly: true }),
    getSession(),
    getTranslations("parcelMessages"),
    getTranslations({ locale: paperLocale, namespace: "parcelArrived" }),
    getTranslations("parcels"),
    getLocale() as Promise<Locale>,
    getTranslations({ locale: paperLocale, namespace: "parcelMessages" }),
  ]);
  const days = (p: ParcelDTO) => wholeDaysSince(p.arrivedAt) ?? 0;
  const row = (p: ParcelDTO, again: boolean): PhoneMessage => ({
    key: `parcel:${p.id}:${again ? "again" : "first"}`,
    name: p.receiverName,
    detail: [t("waybill", { no: p.waybillNo }), p.description, again ? t("days", { count: days(p) }) : null].filter(Boolean).join(" · "),
    phone: p.receiverPhone,
    text: again
      ? tText("againText", { office: tenant.name, name: p.receiverName, no: p.waybillNo, days: days(p) })
      : tArrive("text", { office: tenant.name, name: p.receiverName, no: p.waybillNo, from: p.origin, to: p.destination }),
  });
  const groups = [
    { title: t("arrived"), rows: parcels.filter((p) => days(p) < REMIND_AFTER_DAYS).map((p) => row(p, false)) },
    { title: t("still"), rows: parcels.filter((p) => days(p) >= REMIND_AFTER_DAYS).map((p) => row(p, true)) },
  ].filter((g) => g.rows.length > 0);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href="/parcels?waiting=1" className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary">
          <ChevronLeft className="size-4" aria-hidden />
          {tParcels("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      </div>
      {groups.length > 0 ? <PaperLang lang={paperLocale} /> : null}
      {groups.length === 0 ? <EmptyState icon={PackageCheck} message={t("empty")} /> : <PhoneMessages groups={groups} scope={`transport:${tenant.id}:${userId}`} today={addisToday()} lang={locale} />}
    </div>
  );
}
