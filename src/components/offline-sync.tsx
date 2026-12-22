"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { QueueSheet } from "@/components/galmee/queue-sheet";
import { SyncChip } from "@/components/galmee/sync-chip";
import type { QueueEntry } from "@/lib/galmee/offline-queue";
import { startSyncTriggers } from "@/lib/galmee/sync-triggers";
import { useQueueEntries, useSyncState } from "@/lib/galmee/use-sync-state";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";
import { getOffline } from "@/lib/offline";
import { transportErrorKey } from "@/lib/transport-errors";

/**
 * Header chip for tickets, parcels and cash handovers waiting on this phone; tap opens the list.
 * Replays on reconnect, focus and every minute, then refreshes the screen so seats and totals show the server's numbers.
 */
export function OfflineSync({
  role,
  className,
  replays = true,
}: {
  role: string;
  className?: string;
  /** The shell shows the chip twice (phone header, desktop sidebar); only one copy runs the replays. */
  replays?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("sale");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [{ queue, engine }] = useState(getOffline);
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState(true);
  const [now, setNow] = useState(0);
  const state = useSyncState(engine);
  const entries = useQueueEntries(queue, engine, open);
  const refresh = useCallback(() => router.refresh(), [router]);
  useEffect(() => (replays ? startSyncTriggers(engine) : undefined), [engine, replays]);
  useEffect(() => (replays ? engine.onSynced(refresh) : undefined), [engine, replays, refresh]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const summarize = (e: QueueEntry) => {
    if (e.rpc === "tr_sell_ticket") return t("queuedTicket", { seat: String(e.args.p_seat ?? "") });
    if (e.rpc === "tr_register_parcel") return t("queuedParcel", { name: String(e.args.p_receiver_name ?? "") });
    if (e.rpc === "tr_record_handover") return t("queuedHandover", { amount: formatBirr(Number(e.args.p_amount ?? 0), locale as Locale) });
    if (e.rpc === "tr_log_fuel") return t("queuedFuel", { litres: String(e.args.p_litres ?? "") });
    if (e.rpc === "tr_check_ticket") return t("queuedCheck", { code: String(e.args.p_code ?? "") });
    return t("queuedOther");
  };

  return (
    <>
      <SyncChip
        state={state}
        lang={locale}
        className={className}
        onOpen={() => {
          setNow(Date.now());
          setOpen(true);
        }}
      />
      <QueueSheet
        open={open}
        onClose={() => setOpen(false)}
        lang={locale}
        entries={entries}
        role={role}
        online={online}
        now={now}
        summarize={summarize}
        describeError={(message) => tErrors(transportErrorKey(message))}
        onSendNow={() => void engine.replayNow()}
        onRetry={(seq) => void engine.retry(seq)}
        onDiscard={(e) => void engine.discard(e.seq)}
      />
    </>
  );
}
