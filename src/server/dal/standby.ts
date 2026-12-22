import "server-only";
import { createClient } from "@/lib/supabase/server";
import { transportErrorKey } from "@/lib/transport-errors";
import type { PayMethod, Result } from "@/server/dal/transport";

export type StandbyDTO = { id: string; number: number; name: string | null; phone: string | null; fare: number; method: string; soldAt: string; soldDay: string; soldBy: string };

const COLUMNS = "id, number, passenger_name, passenger_phone, fare, method, sold_at, sold_day, sold_by";
type Row = { id: string; number: number; passenger_name: string | null; passenger_phone: string | null; fare: number; method: string; sold_at: string; sold_day: string | null; sold_by: string };
const toStandby = (r: Row): StandbyDTO => ({
  id: r.id, number: r.number, name: r.passenger_name, phone: r.passenger_phone, fare: Number(r.fare), method: r.method, soldAt: r.sold_at, soldDay: r.sold_day ?? "", soldBy: r.sold_by,
});

/** Standby places of a departure that have neither a seat nor their money back yet, first come first. */
export async function listWaiting(departureId: string): Promise<StandbyDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("tr_standby").select(COLUMNS).eq("departure_id", departureId).eq("status", "waiting").order("number");
  if (error) throw new Error(error.message);
  return (data as Row[]).map(toStandby);
}

export type StandbyDue = StandbyDTO & { departureId: string; origin: string; destination: string; departsAt: string };

/** Standby money to give back: the bus has left, arrived or was cancelled and the place still waits. Oldest first. */
export async function listStandbyDue(): Promise<StandbyDue[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tr_standby")
    .select(`${COLUMNS}, departure_id, tr_departures!inner(departs_at, status, tr_routes(origin, destination))`)
    .eq("status", "waiting")
    .in("tr_departures.status", ["departed", "arrived", "cancelled"])
    .order("sold_at")
    .limit(200);
  if (error) throw new Error(error.message);
  type Due = Row & { departure_id: string; tr_departures: { departs_at: string; tr_routes: { origin: string; destination: string } | null } };
  return (data as unknown as Due[]).map((r) => ({
    ...toStandby(r), departureId: r.departure_id, departsAt: r.tr_departures.departs_at,
    origin: r.tr_departures.tr_routes?.origin ?? "", destination: r.tr_departures.tr_routes?.destination ?? "",
  }));
}

const fail = (message: string): Result<never> => ({ ok: false, error: transportErrorKey(message) });
const field = (data: unknown, key: string): number => Number((data as Record<string, unknown> | null)?.[key]) || 0;

/** Only for a full departure; the database refuses while a seat is free. Returns the place number. */
export async function sellStandby(input: { departure: string; phone: string; name: string; method: PayMethod; clientRef: string }): Promise<Result<number>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tr_sell_standby", {
    p_departure: input.departure, p_phone: input.phone || undefined, p_name: input.name || undefined, p_method: input.method, p_client_ref: input.clientRef || undefined,
  });
  return error ? fail(error.message) : { ok: true, data: field(data, "number") };
}

/** The first in the line gets the seat; its sale time, seller and money stay as they were. */
export async function seatNextStandby(departure: string, seat: number): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("tr_seat_next_standby", { p_departure: departure, p_seat: seat });
  return error ? fail(error.message) : { ok: true, data: undefined };
}

export async function refundStandby(standby: string, reason: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("tr_refund_standby", { p_standby: standby, p_reason: reason });
  return error ? fail(error.message) : { ok: true, data: undefined };
}
