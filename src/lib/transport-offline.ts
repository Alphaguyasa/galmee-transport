import { createOfflineQueue } from "@/lib/galmee/offline-queue";
import { isConnectionLoss, isOldPage } from "@/lib/galmee/steady";

/**
 * RPCs of this app that may wait in the offline queue. Each takes `p_client_ref`,
 * and the server ignores a repeat with the same ref, so a replay never sells a seat twice.
 */
export const TRANSPORT_QUEUEABLE_RPCS = ["tr_sell_ticket", "tr_register_parcel", "tr_record_handover", "tr_log_fuel", "tr_check_ticket", "tr_add_cost"] as const;

export const TRANSPORT_QUEUE_DB = "galmee-transport-queue";

export function createTransportQueue(options: { isClosed?: () => boolean; newRef?: () => string } = {}) {
  return createOfflineQueue({ dbName: TRANSPORT_QUEUE_DB, rpcs: TRANSPORT_QUEUEABLE_RPCS, ...options });
}

/** A validated ticket sale, as the sale form sends it. */
export type TicketSale = {
  departure: string;
  seat: number;
  phone: string;
  name: string;
  method: string;
  channel: string;
  clientRef: string;
};

/** The `tr_sell_ticket` arguments for a sale: the same shape the server path sends, so a replay is the same call. */
export function ticketArgs(sale: TicketSale): Record<string, unknown> {
  return {
    p_departure: sale.departure,
    p_seat: sale.seat,
    p_phone: sale.phone || null,
    p_name: sale.name || null,
    p_method: sale.method,
    p_channel: sale.channel,
    p_client_ref: sale.clientRef,
  };
}

/** The `tr_add_cost` arguments, the same online and from the queue. */
export function costArgs(c: { day: string; kind: string; amount: number; paidFrom: string; vehicle: string; departure: string; note: string; clientRef: string }): Record<string, unknown> {
  return {
    p_day: c.day, p_kind: c.kind, p_amount: c.amount, p_paid_from: c.paidFrom, p_vehicle: c.vehicle || null, p_departure: c.departure || null,
    p_note: c.note || null, p_client_ref: c.clientRef,
  };
}

type EntryLike = { rpc: string; state: string; args: Record<string, unknown> };

/** Seats of this departure that are sold on this phone but still waiting for the network. */
export function queuedSeats(entries: readonly EntryLike[], departure: string): Set<number> {
  const seats = new Set<number>();
  for (const e of entries) {
    if (e.rpc !== "tr_sell_ticket" || e.state !== "pending" || e.args.p_departure !== departure) continue;
    const seat = Number(e.args.p_seat);
    if (Number.isInteger(seat)) seats.add(seat);
  }
  return seats;
}

/**
 * True when a failed server call got no answer from the app: the phone lost the network, a Wi-Fi login page answered
 * instead, the database was not there, or this page is older than the app. The entry then goes through the queue under the
 * same reference, so it counts once whatever became of the first try. A redirect is an answer.
 */
export function isNetworkFailure(error: unknown): boolean {
  return isConnectionLoss(error) || isOldPage(error);
}
