import Link from "next/link";
import { notFound } from "next/navigation";
import { Tag } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ReceiptPreview, type ReceiptLine } from "@/components/galmee/receipt-preview";
import { ReceiptQr } from "@/components/galmee/receipt-qr";
import { PaperLang } from "@/components/transport/paper-lang";
import { PrintButton } from "@/components/transport/print-button";
import { buttonVariants } from "@/components/ui/button";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { waybillCode } from "@/lib/parcel-search";
import { cn } from "@/lib/utils";
import { getSession } from "@/server/dal/session";
import { getParcel } from "@/server/dal/transport";

/**
 * The parcel waybill on the 58 mm printer: the sender keeps it, the receiver shows the waybill
 * number (or the phone the parcel is sent to) to collect. Reprint any time from the parcel list.
 */
export default async function WaybillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const locale = await getPaperLocale();
  const [p, t, tMethods, { tenant }, tScreen] = await Promise.all([
    getParcel(id),
    getTranslations({ locale, namespace: "waybill" }),
    getTranslations({ locale, namespace: "methods" }),
    getSession(),
    getTranslations("waybill"),
  ]);
  if (!p) notFound();

  const lines: ReceiptLine[] = [
    { name: `${p.origin} → ${p.destination}`, qty: "", amount: "" },
    { name: t("from", { name: [p.senderName, p.senderPhone].filter(Boolean).join(" · ") }), qty: "", amount: "" },
    { name: t("to", { name: `${p.receiverName} · ${p.receiverPhone}` }), qty: "", amount: "" },
    { name: p.description, qty: p.weight ? t("kg", { kg: p.weight }) : "", amount: "" },
  ];

  return (
    <div className="grid max-w-md gap-4">
      <PaperLang lang={locale} />
      <ReceiptPreview
        className="mx-0 print:border-0 print:p-0"
        tenantName={tenant.name}
        title={t("title", { no: p.waybillNo })}
        dateLabel={formatEthiopianDate(p.soldAt, locale)}
        lines={lines}
        totals={[{ label: t("paid", { method: tMethods(p.method) }), amount: formatBirr(p.fee, locale) }]}
        extra={
          <div className="grid justify-items-center gap-1 text-center">
            <ReceiptQr value={waybillCode(p.waybillNo)} size={96} label={t("qr", { no: p.waybillNo })} />
            <p className="num text-lg leading-tight font-bold">{p.waybillNo}</p>
          </div>
        }
        footer={t("footer", { no: p.waybillNo })}
      />
      <PrintButton label={tScreen("print")} />
      <Link href={`/parcels/${p.id}/label`} className={cn(buttonVariants({ variant: "outline" }), "bg-card print:hidden")}>
        <Tag aria-hidden />
        {tScreen("labelLink")}
      </Link>
      <Link href="/parcels" className="flex h-12 items-center justify-center text-sm text-primary print:hidden">
        {tScreen("back")}
      </Link>
    </div>
  );
}
