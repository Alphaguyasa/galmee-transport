/**
 * Galmee kit: money recorded without a network counts on the day it was taken.
 *
 * A waiting entry of an earlier day goes to the server through `replay_entry`, with the time it was written down and
 * this phone's own "now" (so a phone whose clock is always wrong still gives the right age). The server decides which
 * day it counts on and remembers when it arrived. Entries of the same day, and calls that are not about money, go the
 * ordinary way. So does everything while the server does not know `replay_entry` yet.
 *
 * Self-contained: other Galmee apps copy src/lib/galmee unchanged.
 */
import { addisDay } from "./eth-calendar";
import type { QueueEntry } from "./offline-queue";
import type { RpcCall, RpcResult } from "./offline-sync";

/** The functions `replay_entry` accepts (the list in the database is the one that counts). */
export const LATE_RPCS: ReadonlySet<string> = new Set([
  "record_sale",
  "record_repayment",
  "wh_record_credit_sale",
  "ph_record_sale",
  "ph_record_repayment",
  "cl_close_visit_and_bill",
  "dr_pay",
  "gr_pay_job",
  "ht_pay_stay",
  "ht_add_charge",
  "rn_record_payment",
  "sc_record_fee_payment",
  "tr_sell_ticket",
  "tr_register_parcel",
]);

export type LateReplayOptions = {
  /** The ordinary way: calls the function itself. */
  call: RpcCall;
  /** Calls `replay_entry`, e.g. `(args) => supabase.rpc("replay_entry", args)`. */
  late: (args: { p_rpc: string; p_args: Record<string, unknown>; p_taken_at: string; p_sent_at: string }) => Promise<RpcResult>;
  /** The app's own change to the arguments on the way out, when it has one. */
  toArgs?: (rpc: string, args: Record<string, unknown>) => Record<string, unknown>;
  /** For tests; defaults to Date.now. */
  now?: () => number;
};

/** The server has no such function (yet): nothing ran, so the ordinary way is safe. */
const isMissing = (res: RpcResult) => res.error?.code === "PGRST202";

export function createLateReplay({ call, late, toArgs = (_rpc, args) => args, now = Date.now }: LateReplayOptions): (entry: QueueEntry) => Promise<RpcResult> {
  return async (entry) => {
    const sent = now();
    if (!LATE_RPCS.has(entry.rpc) || addisDay(new Date(entry.created_at)) === addisDay(new Date(sent))) return call(entry.rpc, entry.args);
    const res = await late({
      p_rpc: entry.rpc,
      p_args: toArgs(entry.rpc, entry.args),
      p_taken_at: new Date(entry.created_at).toISOString(),
      p_sent_at: new Date(sent).toISOString(),
    });
    return isMissing(res) ? call(entry.rpc, entry.args) : res;
  };
}
