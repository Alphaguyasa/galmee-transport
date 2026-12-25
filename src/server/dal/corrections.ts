import "server-only";
import { createClient } from "@/lib/supabase/server";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

/**
 * Names, phones and what is in a parcel, put right after the sale (tr_corrections).
 */
type Failure = { message: string; code?: string } | null;
const UNKNOWN_TABLE = ["PGRST205", "42P01"];

export type CorrectionDTO = { id: string; of: string; was: Record<string, string | number | null>; at: string; byName: string | null };

/** What stood on these tickets or parcels before, newest first; null while the database does not know corrections. */
export async function listCorrections(kind: "ticket" | "parcel", ids: string[]): Promise<CorrectionDTO[] | null> {
  const { data, error } = await (await createClient()).from("tr_corrections").select("id, ticket_id, parcel_id, was, created_by, created_at").in(kind === "ticket" ? "ticket_id" : "parcel_id", ids).order("created_at", { ascending: false }).limit(200);
  if (error && UNKNOWN_TABLE.includes(error.code ?? "")) return null;
  if (error) throw new Error("read_failed");
  const rows = data as { id: string; ticket_id: string | null; parcel_id: string | null; was: CorrectionDTO["was"]; created_by: string | null; created_at: string }[];
  if (rows.length === 0) return [];
  // read-ok: only the names beside the lines; a line without one stays right.
  const { data: people } = await (await createClient()).from("profiles").select("user_id, full_name");
  const names = new Map((people ?? []).map((p) => [p.user_id, p.full_name]));
  return rows.map((r) => ({ id: r.id, of: r.ticket_id ?? r.parcel_id ?? "", was: r.was, at: r.created_at, byName: r.created_by ? (names.get(r.created_by) ?? null) : null }));
}

const answer = (error: Failure): Result => (error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: undefined });

export async function fixTicket(input: { ticket: string; name: string; phone: string }): Promise<Result> {
  const { error } = await (await createClient()).rpc("tr_fix_ticket", { p_ticket: input.ticket, p_name: input.name || undefined, p_phone: input.phone || undefined });
  return answer(error);
}

export async function fixParcel(input: { parcel: string; senderName: string; senderPhone: string; receiverName: string; receiverPhone: string; description: string; weight: number | "" }): Promise<Result> {
  const { error } = await (await createClient()).rpc("tr_fix_parcel", {
    p_parcel: input.parcel, p_sender_name: input.senderName, p_receiver_name: input.receiverName, p_receiver_phone: input.receiverPhone,
    p_description: input.description, p_sender_phone: input.senderPhone || undefined, p_weight: input.weight === "" ? undefined : input.weight,
  });
  return answer(error);
}
