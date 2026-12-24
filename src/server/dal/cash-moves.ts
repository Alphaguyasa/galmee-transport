import "server-only";
import { CASH_MOVE_COLUMNS, moveProblem, toMoves, type CashMove, type MoveInput, type MoveResult } from "@/lib/galmee/cash-moves";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

/**
 * Money out of the drawer (core table `cash_moves`): the moves of these business days, newest first; staff get their own, by
 * RLS. A failed read is an error, because a drawer figure without its moves would be a wrong number shown as a right one.
 */
export async function listCashMoves(from: string, to: string): Promise<CashMove[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (first, last) =>
      supabase
        .from("cash_moves")
        .select(CASH_MOVE_COLUMNS)
        .gte("business_date", from)
        .lte("business_date", to)
        .order("business_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(first, last),
    20_000,
  );
  return toMoves(rows);
}

export async function recordCashMove(m: MoveInput): Promise<MoveResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cash_move_record", {
    p_kind: m.kind, p_amount: m.amount, p_category: m.category ?? undefined, p_note: m.note || undefined, p_method: m.method, p_day: m.day, p_client_ref: m.clientRef,
  });
  return error ? { ok: false, problem: moveProblem(error.message) } : { ok: true };
}

export async function strikeOutCashMove(id: string, reason: string): Promise<MoveResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cash_move_void", { p_move: id, p_reason: reason });
  return error ? { ok: false, problem: moveProblem(error.message) } : { ok: true };
}
