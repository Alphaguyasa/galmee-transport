import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CostKind, PaidFrom } from "@/lib/trip-costs";
import { costArgs } from "@/lib/transport-offline";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

/**
 * Cash paid for trips out of the fares (tr_trip_costs). The table is newer than the generated types, and a database
 * without it answers with an error: then costs are offered nowhere and every other screen works as before.
 */
type Answer = PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
type Query = Answer & { eq(c: string, v: string): Query; gte(c: string, v: string): Query; lte(c: string, v: string): Query; order(c: string, o: { ascending: boolean }): Query; range(from: number, to: number): Query };
type Db = { rpc(fn: string, args: Record<string, unknown>): Answer; from(table: string): { select(columns: string): Query } };
const db = async () => (await createClient()) as unknown as Db;

export type CostDTO = {
  id: string; vehicleId: string; bus: string; departureId: string | null; day: string; kind: CostKind; amount: number; paidFrom: PaidFrom;
  note: string | null; byId: string; by: string | null; at: string; struckOut: boolean; why: string | null;
};
type Row = {
  id: string; vehicle_id: string; departure_id: string | null; day: string; kind: CostKind; amount: number; paid_from: PaidFrom;
  note: string | null; created_by: string; created_at: string; voided_at: string | null; void_reason: string | null; tr_vehicles: { plate: string; name: string | null } | null;
};
const PAGE = 1000;
/** What the server answers for a table it does not have. Any other error is a failed read and must not look like "no costs". */
const UNKNOWN_TABLE = ["PGRST205", "PGRST200", "42P01"];

async function read(narrow: (q: Query) => Query): Promise<CostDTO[] | null> {
  const supabase = await db();
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const query = supabase.from("tr_trip_costs").select("id, vehicle_id, departure_id, day, kind, amount, paid_from, note, created_by, created_at, voided_at, void_reason, tr_vehicles(plate, name)");
    const { data, error } = await narrow(query).order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error && UNKNOWN_TABLE.includes(error.code ?? "")) return null;
    if (error) throw new Error("read_failed");
    rows.push(...(data as Row[]));
    if ((data as Row[]).length < PAGE) break;
  }
  const people = rows.length ? ((await supabase.from("profiles").select("user_id, full_name")).data as { user_id: string; full_name: string }[] | null) : null;
  const names = new Map((people ?? []).map((p) => [p.user_id, p.full_name]));
  return rows.map((r) => ({
    id: r.id, vehicleId: r.vehicle_id, bus: r.tr_vehicles ? (r.tr_vehicles.name ?? r.tr_vehicles.plate) : "", departureId: r.departure_id, day: r.day, kind: r.kind, amount: Number(r.amount),
    paidFrom: r.paid_from, note: r.note, byId: r.created_by, by: names.get(r.created_by) ?? null, at: r.created_at, struckOut: r.voided_at !== null, why: r.void_reason,
  }));
}

/** Null while the database does not know trip costs, in all three. */
export const listTripCosts = (departure: string) => read((q) => q.eq("departure_id", departure));
export const listDayCosts = (day: string) => read((q) => q.eq("day", day));
export const listCostsRange = (from: string, to: string) => read((q) => q.gte("day", from).lte("day", to));

export type CostInput = { day: string; kind: string; amount: number; paidFrom: string; vehicle: string; departure: string; note: string; clientRef: string };

export async function addCost(input: CostInput): Promise<Result> {
  const { error } = await (await db()).rpc("tr_add_cost", costArgs(input));
  return error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: undefined };
}

export async function strikeOutCost(cost: string, reason: string): Promise<Result> {
  const { error } = await (await db()).rpc("tr_void_cost", { p_cost: cost, p_reason: reason });
  return error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: undefined };
}
