import "server-only";
import { createClient } from "@/lib/supabase/server";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

type Before = { vehicle?: string; driver?: string | null; departs_at?: string; seat?: number; departure?: string };
export type ChangeDTO = { id: string; kind: "departure" | "ticket"; reason: string | null; was: Before; became: Before; at: string; byName: string | null };

/** What was changed on a departure, newest first. */
export async function listChanges(departure: string): Promise<ChangeDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tr_changes_log")
    .select("id, kind, reason, was, became, created_by, created_at")
    .eq("departure_id", departure)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error("read_failed");
  const rows = data as { id: string; kind: "departure" | "ticket"; reason: string | null; was: Before; became: Before; created_by: string | null; created_at: string }[];
  if (rows.length === 0) return [];
  // read-ok: only the names beside the figures; a line without one stays right.
  const { data: people } = await supabase.from("profiles").select("user_id, full_name");
  const names = new Map((people ?? []).map((p) => [p.user_id, p.full_name]));
  return rows.map((r) => ({ id: r.id, kind: r.kind, reason: r.reason, was: r.was, became: r.became, at: r.created_at, byName: r.created_by ? (names.get(r.created_by) ?? null) : null }));
}

const refused = (error: { message: string }): Result<never> => ({ ok: false, error: transportErrorKey(error.message) });

/** Answers with how many passengers get a message about it. */
export async function changeDeparture(input: { departure: string; vehicle: string; driver: string; departsAt: string; reason: string; tell: boolean }): Promise<Result<number>> {
  const { data, error } = await (await createClient()).rpc("tr_change_departure", {
    p_departure: input.departure, p_vehicle: input.vehicle, p_driver: input.driver || undefined, p_departs_at: input.departsAt, p_reason: input.reason, p_tell: input.tell,
  });
  return error ? refused(error) : { ok: true, data: Number(data) };
}

export async function moveTicket(input: { ticket: string; to: string; seat: number }): Promise<Result> {
  const { error } = await (await createClient()).rpc("tr_move_ticket", { p_ticket: input.ticket, p_departure: input.to, p_seat: input.seat });
  return error ? refused(error) : { ok: true, data: undefined };
}
