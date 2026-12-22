import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ReceiptQr } from "@/components/galmee/receipt-qr";
import { PrintButton } from "@/components/transport/print-button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { waybillCode } from "@/lib/parcel-search";
import { getSession } from "@/server/dal/session";
import { getParcel } from "@/server/dal/transport";

/**
 * The label stuck on the parcel itself (58 mm printer): where it goes and its number large enough to read on a
 * shelf, with the QR the counter scans when the receiver comes. Phones show only their last digits, because
 * everyone near the shelf can read it.
 */
export default async function ParcelLabelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [p, t, { tenant }, locale] = await Promise.all([getParcel(id), getTranslations("waybill"), getSession(), getLocale() as Promise<Locale>]);
  if (!p) notFound();

  return (
    <div className="grid max-w-md gap-4">
      <h1 className="text-2xl font-bold print:hidden">{t("labelTitle")}</h1>
      <div className="receipt-paper receipt-58 mx-0 grid w-[58mm] max-w-full gap-2 border bg-white p-3 text-center text-black print:border-0 print:p-0" data-width={58}>
        <p className="text-xl leading-tight font-bold break-words">{p.destination}</p>
        <p className="text-sm break-words">{t("labelFrom", { from: p.origin })}</p>
        <p className="num border-y-2 border-black py-1 text-4xl leading-tight font-bold">{p.waybillNo}</p>
        <ReceiptQr value={waybillCode(p.waybillNo)} size={120} label={t("qr", { no: p.waybillNo })} />
        <p className="num text-base leading-tight font-bold break-words">
          {p.receiverName} · …{p.receiverPhone.slice(-3)}
        </p>
        <p className="num text-[0.8125rem] break-words">
          {p.description}
          {p.weight ? ` · ${t("kg", { kg: p.weight })}` : ""}
        </p>
        <p className="num text-[0.8125rem] break-words">
          {tenant.name} · {formatEthiopianDate(p.soldAt, locale, { withEra: false })}
        </p>
      </div>
      <PrintButton label={t("labelPrint")} />
      <Link href="/parcels" className="flex h-12 items-center justify-center text-sm text-primary print:hidden">{t("back")}</Link>
    </div>
  );
}
