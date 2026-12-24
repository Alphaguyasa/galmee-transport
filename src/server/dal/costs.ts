import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import { readPages } from "@/lib/read-pages";
import type { CostKind, PaidFrom } from "@/lib/trip-costs";
import { costArgs } from "@/lib/transport-offline";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

/** Cash paid for trips out of the fares (tr_trip_costs). */
export type CostDTO = {
  id: string; vehicleId: string; bus: string; departureId: string | null; routeId: string | null; day: string; kind: CostKind; amount: number; paidFrom: PaidFrom;
  note: string | null; byId: string; by: string | null; at: string; struckOut: boolean; why: string | null;
};
type Row = {
  id: string; vehicle_id: string; departure_id: string | null; day: string; kind: CostKind; amount: number; paid_from: PaidFrom;
  note: string | null; created_by: string; created_at: string; voided_at: string | null; void_reason: string | null; tr_vehicles: { plate: string; name: string | null } | null; tr_departures: { route_id: string } | null;
};
const COLUMNS = "id, vehicle_id, departure_id, day, kind, amount, paid_from, note, created_by, created_at, voided_at, void_reason, tr_vehicles(plate, name), tr_departures(route_id)";
const CAP = 50_000;

async function read(where: { departure: string } | { from: string; to: string }): Promise<CostDTO[]> {
  const supabase = await createClient();
  const { rows: found } = await readPages((a, b) => {
    const all = supabase.from("tr_trip_costs").select(COLUMNS);
    const some = "departure" in where ? all.eq("departure_id", where.departure) : all.gte("day", where.from).lte("day", where.to);
    return some.order("created_at", { ascending: false }).order("id").range(a, b);
  }, CAP);
  const rows = found as unknown as Row[];
  const people = rows.length ? ((await supabase.from("profiles").select("user_id, full_name")).data as { user_id: string; full_name: string }[] | null) : null;
  const names = new Map((people ?? []).map((p) => [p.user_id, p.full_name]));
  return rows.map((r) => ({
    id: r.id, vehicleId: r.vehicle_id, bus: r.tr_vehicles ? (r.tr_vehicles.name ?? r.tr_vehicles.plate) : "", departureId: r.departure_id, routeId: r.tr_departures?.route_id ?? null, day: r.day, kind: r.kind, amount: Number(r.amount),
    paidFrom: r.paid_from, note: r.note, byId: r.created_by, by: names.get(r.created_by) ?? null, at: r.created_at, struckOut: r.voided_at !== null, why: r.void_reason,
  }));
}

export const listTripCosts = (departure: string) => read({ departure });
export const listDayCosts = (day: string) => read({ from: day, to: day });
export const listCostsRange = (from: string, to: string) => read({ from, to });

export type CostInput = { day: string; kind: string; amount: number; paidFrom: string; vehicle: string; departure: string; note: string; clientRef: string };

export async function addCost(input: CostInput): Promise<Result> {
  const { error } = await (await createClient()).rpc("tr_add_cost", costArgs(input) as Database["public"]["Functions"]["tr_add_cost"]["Args"]);
  return error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: undefined };
}

export async function strikeOutCost(cost: string, reason: string): Promise<Result> {
  const { error } = await (await createClient()).rpc("tr_void_cost", { p_cost: cost, p_reason: reason });
  return error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: undefined };
}
