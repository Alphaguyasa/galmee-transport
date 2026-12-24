"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CloudUpload } from "lucide-react";
import { useSyncState } from "@/lib/galmee/use-sync-state";
import { getOffline } from "@/lib/offline";

/** Beside a day's total: what this phone recorded without a network and has not sent is not in the figure yet. */
export function UnsentNote() {
  const t = useTranslations("myDay");
  const [{ engine }] = useState(getOffline);
  const { pending } = useSyncState(engine);
  if (pending === 0) return null;
  return (
    <p role="status" className="flex items-start gap-2 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm font-semibold">
      <CloudUpload aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
      {t("unsent", { count: pending })}
    </p>
  );
}
