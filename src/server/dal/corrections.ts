import "server-only";
import { createClient } from "@/lib/supabase/server";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

/**
 * Names, phones and what is in a parcel, put right after the sale (tr_corrections). The table is newer than the generated
 * types; a database without it answers with an error of its own, and then correcting is offered nowhere.
 */
type Failure = { message: string; code?: string } | null;
type Query = PromiseLike<{ data: unknown; error: Failure }> & { in(c: string, v: string[]): Query; order(c: string, o: { ascending: boolean }): Query; limit(n: number): Query };
type Db = {
  from(table: "tr_corrections"): { select(columns: string): Query };
  rpc(name: "tr_fix_ticket" | "tr_fix_parcel", args: Record<string, unknown>): PromiseLike<{ error: Failure }>;
};
const db = async () => (await createClient()) as unknown as Db;
const UNKNOWN_TABLE = ["PGRST205", "42P01"];

export type CorrectionDTO = { id: string; of: string; was: Record<string, string | number | null>; at: string; byName: string | null };

/** What stood on these tickets or parcels before, newest first; null while the database does not know corrections. */
export async function listCorrections(kind: "ticket" | "parcel", ids: string[]): Promise<CorrectionDTO[] | null> {
  const column = `${kind}_id`;
  const { data, error } = await (await db()).from("tr_corrections").select(`id, ${column}, was, created_by, created_at`).in(column, ids).order("created_at", { ascending: false }).limit(200);
  if (error && UNKNOWN_TABLE.includes(error.code ?? "")) return null;
  if (error) throw new Error("read_failed");
  const rows = data as { id: string; ticket_id?: string; parcel_id?: string; was: CorrectionDTO["was"]; created_by: string | null; created_at: string }[];
  if (rows.length === 0) return [];
  // read-ok: only the names beside the lines; a line without one stays right.
  const { data: people } = await (await createClient()).from("profiles").select("user_id, full_name");
  const names = new Map((people ?? []).map((p) => [p.user_id, p.full_name]));
  return rows.map((r) => ({ id: r.id, of: r.ticket_id ?? r.parcel_id ?? "", was: r.was, at: r.created_at, byName: r.created_by ? (names.get(r.created_by) ?? null) : null }));
}

const answer = (error: Failure): Result => (error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: undefined });

export async function fixTicket(input: { ticket: string; name: string; phone: string }): Promise<Result> {
  const { error } = await (await db()).rpc("tr_fix_ticket", { p_ticket: input.ticket, p_name: input.name || null, p_phone: input.phone || null });
  return answer(error);
}

export async function fixParcel(input: { parcel: string; senderName: string; senderPhone: string; receiverName: string; receiverPhone: string; description: string; weight: number | "" }): Promise<Result> {
  const { error } = await (await db()).rpc("tr_fix_parcel", {
    p_parcel: input.parcel, p_sender_name: input.senderName, p_receiver_name: input.receiverName, p_receiver_phone: input.receiverPhone,
    p_description: input.description, p_sender_phone: input.senderPhone || null, p_weight: input.weight === "" ? null : input.weight,
  });
  return answer(error);
}
