import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { LateReturn } from "@/lib/late-returns";

type Row = {
  kind: LateReturn["kind"]; id: string; no: number; who: string | null; phone: string | null; origin: string | null; destination: string | null; departure_id: string | null; departs_at: string | null;
  amount: number; method: string; onboard: boolean; sold_day: string; sold_at: string; sold_by: string; given_day: string; given_at: string; given_by: string; reason: string | null;
};

/**
 * Everything given back on a later day than it was sold that touches this day, sold on it or given back on it. Staff get
 * only what they sold or gave back themselves. Empty where the database still counts it on the day of the sale.
 */
export async function listLateReturns(day: string): Promise<LateReturn[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tr_late_returns" as never, { p_day: day } as never);
  if (error) {
    if (error.code === "PGRST202") return [];
    throw new Error("read_failed");
  }
  const rows = (data ?? []) as Row[];
  // read-ok: only the names beside the figures; a line without one stays right.
  const { data: people } = rows.length ? await supabase.from("profiles").select("user_id, full_name").in("user_id", [...new Set(rows.map((r) => r.given_by))]) : { data: [] };
  const names = new Map((people ?? []).map((p) => [p.user_id, p.full_name]));
  return rows.map((r) => ({
    id: r.id, kind: r.kind, no: Number(r.no), who: r.who, phone: r.phone, route: r.origin ? `${r.origin} → ${r.destination}` : "", departureId: r.departure_id, departsAt: r.departs_at,
    amount: Number(r.amount), method: r.method, onboard: r.onboard, soldDay: r.sold_day, soldAt: r.sold_at, soldBy: r.sold_by,
    givenDay: r.given_day, givenAt: r.given_at, givenBy: r.given_by, giver: names.get(r.given_by) ?? "", reason: r.reason,
  }));
}
