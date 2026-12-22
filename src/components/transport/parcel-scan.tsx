"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { QrScanner } from "@/components/galmee/qr-scanner";
import { readWaybillCode } from "@/lib/parcel-search";

/** Scans the QR on a waybill or on the parcel's label and opens that parcel in the list. */
export function ParcelScan() {
  const t = useTranslations("parcels");
  const locale = useLocale();
  const router = useRouter();
  const [wrong, setWrong] = useState(false);
  return (
    <div className="grid gap-2">
      <QrScanner
        lang={locale}
        label={t("scan")}
        onCode={(code) => {
          const no = readWaybillCode(code);
          setWrong(no === null);
          if (no !== null) router.push(`/parcels?q=${no}`);
        }}
        onManual={() => document.getElementById("q")?.focus()}
      />
      {wrong ? <p role="alert" className="text-sm font-semibold text-destructive">{t("scanWrong")}</p> : null}
    </div>
  );
}
