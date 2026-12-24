import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { PaperKind } from "@/lib/papers";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

export type PaperDTO = { id: string; holder: "vehicle" | "driver"; holderId: string; holderName: string; holderActive: boolean; kind: PaperKind; label: string | null; number: string | null; expiresOn: string };
/** Papers of buses and drivers in use, the soonest to run out first. Owner and manager (RLS). A failed read is an error, never "no papers". */
export async function listPapers(): Promise<PaperDTO[]> {
  const { data, error } = await (await createClient())
    .from("tr_papers")
    .select("id, vehicle_id, driver_id, kind, label, number, expires_on, tr_vehicles(plate, name, active), tr_drivers(name, active)")
    .eq("active", true)
    .order("expires_on")
    .order("id")
    .limit(1000);
  if (error) throw new Error("read_failed");
  return data.map((r) => ({
    id: r.id, holder: r.vehicle_id ? "vehicle" : "driver", holderId: r.vehicle_id ?? r.driver_id ?? "",
    holderName: r.tr_vehicles ? [r.tr_vehicles.name, r.tr_vehicles.plate].filter(Boolean).join(" · ") : (r.tr_drivers?.name ?? ""),
    holderActive: (r.tr_vehicles ?? r.tr_drivers)?.active ?? false, kind: r.kind as PaperKind, label: r.label, number: r.number, expiresOn: r.expires_on,
  }));
}

const refused = (error: { message: string; code?: string }): Result<never> => ({ ok: false, error: error.code === "23505" ? "paper_exists" : error.code === "42501" ? "not_allowed" : transportErrorKey(error.message) });

export async function addPaper(input: { holder: "vehicle" | "driver"; holderId: string; kind: PaperKind; label: string; number: string; expiresOn: string }): Promise<Result> {
  const { error } = await (await createClient()).from("tr_papers").insert({
    ...(input.holder === "vehicle" ? { vehicle_id: input.holderId } : { driver_id: input.holderId }), kind: input.kind, label: input.kind === "other" ? input.label : null, number: input.number || null, expires_on: input.expiresOn,
  });
  return error ? refused(error) : { ok: true, data: undefined };
}

async function change(id: string, row: { number?: string | null; expires_on?: string; active?: boolean }): Promise<Result> {
  const { data, error } = await (await createClient()).from("tr_papers").update(row).eq("id", id).select("id").maybeSingle();
  // Row-level security hides what somebody may not change, so "no row" is a refusal too.
  return error ? refused(error) : data ? { ok: true, data: undefined } : { ok: false, error: "not_allowed" };
}

export const renewPaper = (input: { id: string; number: string; expiresOn: string }) => change(input.id, { number: input.number || null, expires_on: input.expiresOn });
export const dropPaper = (id: string) => change(id, { active: false });
