import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { PaperKind } from "@/lib/papers";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

/**
 * Papers of buses and drivers (tr_papers). The table is newer than the generated types, and a database without it answers
 * with an error: then papers are offered nowhere and every other screen works as before.
 */
type Failure = { message: string; code?: string } | null;
type Answer = PromiseLike<{ data: unknown; error: Failure }>;
type Query = Answer & { eq(c: string, v: string | boolean): Query; order(c: string): Query; limit(n: number): Query; select(columns: string): Query; maybeSingle(): Answer };
type Db = { from(table: "tr_papers"): { select(columns: string): Query; insert(row: Record<string, unknown>): Answer; update(row: Record<string, unknown>): Query } };
const db = async () => (await createClient()) as unknown as Db;
/** What the server answers for a table it does not have. Any other error is a failed read and must not look like "no papers". */
const UNKNOWN_TABLE = ["PGRST205", "PGRST200", "42P01"];

export type PaperDTO = { id: string; holder: "vehicle" | "driver"; holderId: string; holderName: string; holderActive: boolean; kind: PaperKind; label: string | null; number: string | null; expiresOn: string };
type Row = {
  id: string; vehicle_id: string | null; driver_id: string | null; kind: PaperKind; label: string | null; number: string | null; expires_on: string;
  tr_vehicles: { plate: string; name: string | null; active: boolean } | null; tr_drivers: { name: string; active: boolean } | null;
};

/** Every paper in use, the soonest to run out first; null while the database does not know papers. Owner and manager (RLS). */
export async function listPapers(): Promise<PaperDTO[] | null> {
  const { data, error } = await (await db())
    .from("tr_papers")
    .select("id, vehicle_id, driver_id, kind, label, number, expires_on, tr_vehicles(plate, name, active), tr_drivers(name, active)")
    .eq("active", true)
    .order("expires_on")
    .order("id")
    .limit(1000);
  if (error && UNKNOWN_TABLE.includes(error.code ?? "")) return null;
  if (error) throw new Error("read_failed");
  return (data as Row[]).map((r) => ({
    id: r.id, holder: r.vehicle_id ? "vehicle" : "driver", holderId: r.vehicle_id ?? r.driver_id ?? "",
    holderName: r.tr_vehicles ? [r.tr_vehicles.name, r.tr_vehicles.plate].filter(Boolean).join(" · ") : (r.tr_drivers?.name ?? ""),
    holderActive: (r.tr_vehicles ?? r.tr_drivers)?.active ?? false, kind: r.kind, label: r.label, number: r.number, expiresOn: r.expires_on,
  }));
}

const refused = (error: NonNullable<Failure>): Result<never> => ({ ok: false, error: error.code === "23505" ? "paper_exists" : error.code === "42501" ? "not_allowed" : transportErrorKey(error.message) });

export async function addPaper(input: { holder: "vehicle" | "driver"; holderId: string; kind: PaperKind; label: string; number: string; expiresOn: string }): Promise<Result> {
  const { error } = await (await db()).from("tr_papers").insert({
    [input.holder === "vehicle" ? "vehicle_id" : "driver_id"]: input.holderId, kind: input.kind, label: input.kind === "other" ? input.label : null, number: input.number || null, expires_on: input.expiresOn,
  });
  return error ? refused(error) : { ok: true, data: undefined };
}

async function change(id: string, row: Record<string, unknown>): Promise<Result> {
  const { data, error } = await (await db()).from("tr_papers").update(row).eq("id", id).select("id").maybeSingle();
  // Row-level security hides what somebody may not change, so "no row" is a refusal too.
  return error ? refused(error) : data ? { ok: true, data: undefined } : { ok: false, error: "not_allowed" };
}

export const renewPaper = (input: { id: string; number: string; expiresOn: string }) => change(input.id, { number: input.number || null, expires_on: input.expiresOn });
export const dropPaper = (id: string) => change(id, { active: false });
