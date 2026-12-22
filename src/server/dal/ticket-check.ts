import "server-only";
import { createClient } from "@/lib/supabase/server";
import { readOutcome, type CheckOutcome, type ManifestSeat } from "@/lib/ticket-check";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

/** The sold seats of a departure with their codes, for checking at the door (refused outside a day either way). */
export async function getManifest(departureId: string): Promise<Result<ManifestSeat[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tr_departure_manifest", { p_departure: departureId });
  if (error) return { ok: false, error: transportErrorKey(error.message) };
  type Row = { ticket_id: string; seat: number; check_code: string | null; name: string | null; phone_tail: string | null; checked_in_at: string | null };
  return {
    ok: true,
    data: ((data ?? []) as Row[]).map((r) => ({
      ticketId: r.ticket_id, seat: r.seat, code: r.check_code, name: r.name || null, phoneTail: r.phone_tail || null, checkedAt: r.checked_in_at,
    })),
  };
}

export async function checkTicket(input: { departure: string; code: string; clientRef: string }): Promise<Result<CheckOutcome>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tr_check_ticket", { p_code: input.code, p_departure: input.departure, p_client_ref: input.clientRef });
  return error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: readOutcome(data) };
}
