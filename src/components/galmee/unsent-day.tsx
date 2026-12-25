"use client";

import { useState } from "react";
import { CloudUpload } from "lucide-react";
import { unsentDayStrings } from "@/lib/galmee/unsent-day";
import { useSyncState } from "@/lib/galmee/use-sync-state";
import { getOffline } from "@/lib/offline";

/**
 * On an end-of-day screen: money recorded without a network and still waiting on this phone is not in the figures, and
 * the server counts it on the day it arrives. Closing the day first would leave the drawer over today and short tomorrow.
 */
export function UnsentDay({ lang }: { lang: string }) {
  const [{ engine }] = useState(getOffline);
  const { pending } = useSyncState(engine);
  if (pending === 0) return null;
  const s = unsentDayStrings(lang);
  return (
    <p role="status" className="flex items-start gap-2 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm md:max-w-md print:hidden">
      <CloudUpload aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
      <span className="min-w-0">
        <span className="block font-semibold">{s.waiting(pending)}</span>
        {s.why}
      </span>
    </p>
  );
}
