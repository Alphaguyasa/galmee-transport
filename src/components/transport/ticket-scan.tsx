"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { QrScanner } from "@/components/galmee/qr-scanner";
import { cleanCode } from "@/lib/ticket-check";

/** Scans the QR on a ticket and opens it in the list of found tickets. */
export function TicketScan() {
  const t = useTranslations("findTicket");
  const locale = useLocale();
  const router = useRouter();
  const [wrong, setWrong] = useState(false);
  return (
    <div className="grid gap-2">
      <QrScanner
        lang={locale}
        label={t("scan")}
        onCode={(raw) => {
          const code = cleanCode(raw);
          setWrong(code === null);
          if (code !== null) router.push(`/tickets?q=${code}`);
        }}
        onManual={() => document.getElementById("q")?.focus()}
      />
      {wrong ? <p role="alert" className="text-sm font-semibold text-destructive">{t("scanWrong")}</p> : null}
    </div>
  );
}
