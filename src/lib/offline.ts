"use client";

import type { OfflineQueue } from "@/lib/galmee/offline-queue";
import { createLateReplay } from "@/lib/galmee/late-replay";
import { createSyncEngine, type RpcCall, type SyncEngine } from "@/lib/galmee/offline-sync";
import { lateCheck, lateChecks } from "@/lib/late-checks";
import type { Json } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { createTransportQueue } from "@/lib/transport-offline";

/** Says whether the business is read-only (unpaid after the grace days, or closed). Set by the signed-in frame. */
let writeLocked: () => boolean = () => false;
export function setWriteLock(check: (() => boolean) | null): void {
  writeLocked = check ?? (() => false);
}

let instance: { queue: OfflineQueue; engine: SyncEngine } | null = null;

/** One queue and one replay engine per browser tab. */
export function getOffline(): { queue: OfflineQueue; engine: SyncEngine } {
  if (instance) return instance;
  const supabase = createClient();
  const queue = createTransportQueue();
  const call: RpcCall = async (rpc, args) => {
    // The queue only accepts the money RPCs on its list, so no other name reaches this call.
    // The name is only known at run time, hence the cast.
    const { data, error, status } = await supabase.rpc(rpc as never, args as never);
    if (!error && rpc === "tr_check_ticket") {
      // Still in the queue means it waited for the network: the passenger is already on the bus, so a "no" must not get lost.
      const waited = (await queue.list("pending")).find((e) => e.client_ref === args.p_client_ref);
      const refused = waited ? lateCheck(waited, data) : null;
      if (refused) lateChecks.add(refused);
    }
    return { data, error, status };
  };
  // Money of an earlier day goes with the time it was taken, so it counts on that day.
  const replay = createLateReplay({
    call,
    late: async (args) => {
      const { data, error, status } = await supabase.rpc("replay_entry", { ...args, p_args: args.p_args as Json });
      return { data, error, status };
    },
  });
  instance = { queue, engine: createSyncEngine({ queue, call, replay, isClosed: () => writeLocked() }) };
  return instance;
}
