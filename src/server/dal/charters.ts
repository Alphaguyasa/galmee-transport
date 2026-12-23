import "server-only";
import { instant, type CharterStatus, type HiredBus } from "@/lib/charters";
import { createClient } from "@/lib/supabase/server";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

/**
 * Whole buses hired out (tr_charters). The tables and functions are newer than the generated types, and a database
 * without them answers with an error: then nothing about charters is shown and every other screen works as before.
 */
type Answer = PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
type Query = Answer & { eq(c: string, v: string): Query; order(c: string, o: { ascending: boolean }): Query; limit(n: number): Query; maybeSingle(): Answer };
type Db = { rpc(fn: string, args: Record<string, unknown>): Answer; from(table: string): { select(columns: string): Query } };
const db = async () => (await createClient()) as unknown as Db;

export type CharterDTO = {
  id: string; number: number; name: string; phone: string; pickup: string; destination: string; startsAt: string; endsAt: string;
  vehicleId: string | null; vehicle: string | null; driverId: string | null; driver: string | null;
  price: number; paid: number; balance: number; note: string | null; status: CharterStatus; cancelReason: string | null;
};
type Row = {
  id: string; number: number; customer_name: string; customer_phone: string; pickup: string; destination: string; starts_at: string; ends_at: string;
  vehicle_id: string | null; driver_id: string | null; price: number; paid_total: number; balance: number; note: string | null; status: CharterStatus; cancel_reason: string | null;
  tr_vehicles: { plate: string; name: string | null } | null; tr_drivers: { name: string } | null;
};
const COLUMNS =
  "id, number, customer_name, customer_phone, pickup, destination, starts_at, ends_at, vehicle_id, driver_id, price, paid_total, balance, note, status, cancel_reason, tr_vehicles(plate, name), tr_drivers(name)";
const toCharter = (r: Row): CharterDTO => ({
  id: r.id, number: r.number, name: r.customer_name, phone: r.customer_phone, pickup: r.pickup, destination: r.destination, startsAt: instant(r.starts_at), endsAt: instant(r.ends_at),
  vehicleId: r.vehicle_id, vehicle: r.tr_vehicles ? (r.tr_vehicles.name ?? r.tr_vehicles.plate) : null, driverId: r.driver_id, driver: r.tr_drivers?.name ?? null,
  price: Number(r.price), paid: Number(r.paid_total), balance: Number(r.balance), note: r.note, status: r.status, cancelReason: r.cancel_reason,
});

/** The last 300 hires; null while the database does not know charters. Owner and manager only (RLS). */
export async function listCharters(): Promise<CharterDTO[] | null> {
  const { data, error } = await (await db()).from("tr_charters").select(COLUMNS).order("starts_at", { ascending: false }).limit(300);
  return error ? null : (data as Row[]).map(toCharter);
}

export type CharterPaymentDTO = { id: string; amount: number; method: "cash" | "telebirr" | "cbe_birr" | "bank"; at: string; /** Why it was taken back, on a payment that was. */ takenBack: string | null; isReversal: boolean };

export async function getCharter(id: string): Promise<{ charter: CharterDTO; payments: CharterPaymentDTO[] } | null> {
  const supabase = await db();
  const [charter, payments] = await Promise.all([
    supabase.from("tr_charters").select(COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("tr_charter_payments").select("id, amount, method, reverses_id, reason, created_at").eq("charter_id", id).order("created_at", { ascending: true }).limit(200),
  ]);
  if (charter.error || payments.error || !charter.data) return null;
  const rows = payments.data as { id: string; amount: number; method: CharterPaymentDTO["method"]; reverses_id: string | null; reason: string | null; created_at: string }[];
  const why = new Map(rows.filter((p) => p.reverses_id).map((p) => [p.reverses_id, p.reason]));
  return {
    charter: toCharter(charter.data as Row),
    payments: rows.map((p) => ({ id: p.id, amount: Number(p.amount), method: p.method, at: p.created_at, takenBack: why.get(p.id) ?? null, isReversal: p.reverses_id !== null })),
  };
}

/** Buses away on a confirmed hire on that day, for everyone who plans or sells; empty while charters are unknown. */
export async function hiredBuses(day: string): Promise<HiredBus[]> {
  const from = Date.parse(`${day}T00:00:00+03:00`);
  const { data, error } = await (await db()).rpc("tr_charter_days", { p_from: new Date(from).toISOString(), p_to: new Date(from + 86_400_000).toISOString() });
  if (error) return [];
  return (data as { vehicle_id: string; starts_at: string; ends_at: string }[]).map((r) => ({ vehicleId: r.vehicle_id, startsAt: instant(r.starts_at), endsAt: instant(r.ends_at) }));
}

const refused = (error: { message: string }): Result<never> => ({ ok: false, error: transportErrorKey(error.message) });
const answer = (error: { message: string } | null): Result => (error ? refused(error) : { ok: true, data: undefined });

export async function saveCharter(input: {
  charter: string; name: string; phone: string; pickup: string; destination: string; startsAt: string; endsAt: string; price: number; vehicle: string; driver: string; note: string; clientRef: string;
}): Promise<Result<string>> {
  const { data, error } = await (await db()).rpc("tr_save_charter", {
    p_name: input.name, p_phone: input.phone, p_pickup: input.pickup, p_destination: input.destination, p_starts: input.startsAt, p_ends: input.endsAt, p_price: input.price,
    p_charter: input.charter || null, p_vehicle: input.vehicle || null, p_driver: input.driver || null, p_note: input.note || null, p_client_ref: input.clientRef || null,
  });
  return error ? refused(error) : { ok: true, data: String(data) };
}

export async function setCharterStatus(charter: string, status: "confirmed" | "done" | "cancelled", reason: string): Promise<Result> {
  return answer((await (await db()).rpc("tr_set_charter_status", { p_charter: charter, p_status: status, p_reason: reason || null })).error);
}

export async function payCharter(input: { charter: string; amount: number; method: string; clientRef: string }): Promise<Result> {
  return answer((await (await db()).rpc("tr_pay_charter", { p_charter: input.charter, p_amount: input.amount, p_method: input.method, p_client_ref: input.clientRef })).error);
}

export async function reverseCharterPayment(payment: string, reason: string): Promise<Result> {
  return answer((await (await db()).rpc("tr_reverse_charter_payment", { p_payment: payment, p_reason: reason })).error);
}
