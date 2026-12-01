"use client";

import type { OfflineQueue } from "@/lib/galmee/offline-queue";
import { createSyncEngine, type RpcCall, type SyncEngine } from "@/lib/galmee/offline-sync";
import { createClient } from "@/lib/supabase/client";
import { createTransportQueue } from "@/lib/transport-offline";

let instance: { queue: OfflineQueue; engine: SyncEngine } | null = null;

/** One queue and one replay engine per browser tab. */
export function getOffline(): { queue: OfflineQueue; engine: SyncEngine } {
  if (instance) return instance;
  const supabase = createClient();
  const call: RpcCall = async (rpc, args) => {
    // The queue only accepts the money RPCs on its list, so no other name reaches this call.
    // The tr_* functions are not in the generated types yet, hence the cast.
    const { data, error, status } = await supabase.rpc(rpc as never, args as never);
    return { data, error, status };
  };
  const queue = createTransportQueue();
  instance = { queue, engine: createSyncEngine({ queue, call }) };
  return instance;
}
