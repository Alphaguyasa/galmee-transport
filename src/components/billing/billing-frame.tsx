"use client";

import { useEffect, useState } from "react";
import { createBillingStore, type FeatureMap } from "@/lib/galmee/billing";
import { BillingProvider } from "@/lib/galmee/use-billing";
import { getOffline, setWriteLock } from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";

/** Nothing is on the Plus plan only yet. */
const FEATURES: FeatureMap = {};

/** The business's subscription state for every signed-in screen, with its last known copy kept on this device. */
export function BillingFrame({ tenantId, children }: { tenantId: string; children: React.ReactNode }) {
  const [store] = useState(() => {
    let storage: Storage | null = null;
    try {
      storage = typeof window === "undefined" ? null : window.localStorage;
    } catch {
      // Private mode or blocked storage: the state is read from the server each time.
    }
    return createBillingStore({ fetchStatus: async () => createClient().rpc("billing_status"), storage, storageKey: `galmee.billing.${tenantId}` });
  });
  // The offline queue follows the last known state: read-only means nothing new is queued, and what waits is held.
  useEffect(() => {
    setWriteLock(store.isLocked);
    let was = store.isLocked();
    const stop = store.subscribe(() => {
      const now = store.isLocked();
      // Paid: what waited goes now, not at the next minute.
      if (was && !now) void getOffline().engine.replayNow();
      was = now;
    });
    return () => {
      stop();
      setWriteLock(null);
    };
  }, [store]);
  return (
    <BillingProvider store={store} features={FEATURES}>
      {children}
    </BillingProvider>
  );
}
