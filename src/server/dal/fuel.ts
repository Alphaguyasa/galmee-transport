import "server-only";
import { createClient } from "@/lib/supabase/server";
import { fuelVerdict, type FuelFill, type FuelVerdict } from "@/lib/fuel";
import { readPages } from "@/lib/read-pages";
import { transportErrorKey } from "@/lib/transport-errors";
import type { Result } from "@/server/dal/transport";

export type BusFuelStats = {
  busId: string;
  plate: string;
  name: string | null;
  last: { id: string; day: string; litres: number; cost: number; odoKm: number | null; flagged: boolean; rate: number | null; usual: number | null; rateKind: "l100" | "lpd" | null } | null;
  fills30: number;
  usualL100: number | null;
  usualPerDay: number | null;
};

const n = (v: number | null) => (v === null ? null : Number(v));

/** Every active bus with its last fill, the flag on it and its 30-day usual. */
export async function listFuelStats(): Promise<BusFuelStats[]> {
  const supabase = await createClient();
  const [stats, active] = await Promise.all([
    supabase.from("tr_fuel_stats").select("*").order("plate").limit(1000),
    supabase.from("tr_vehicles").select("id").eq("active", true).limit(1000),
  ]);
  if (stats.error) throw new Error(stats.error.message);
  if (active.error) throw new Error(active.error.message);
  const live = new Set(active.data.map((v) => v.id));
  return stats.data.flatMap((s) =>
    s.bus_id && live.has(s.bus_id)
      ? [{
          busId: s.bus_id,
          plate: s.plate ?? "",
          name: s.name,
          last: s.last_fill_id && s.last_filled_on
            ? {
                id: s.last_fill_id, day: s.last_filled_on, litres: Number(s.last_litres), cost: Number(s.last_cost), odoKm: s.last_odo_km,
                flagged: Boolean(s.last_flagged), rate: n(s.last_rate), usual: n(s.last_median), rateKind: s.last_rate_kind as "l100" | "lpd" | null,
              }
            : null,
          fills30: s.fills_30d ?? 0,
          usualL100: n(s.median_l100_30d),
          usualPerDay: n(s.median_lpd_30d),
        }]
      : [],
  );
}

const FILL_COLUMNS = "id, bus_id, filled_on, created_at, litres, cost, odo_km, station, km, litres_per_100km, birr_per_km, rate, rate_kind";
type FillRow = {
  id: string | null; bus_id: string | null; filled_on: string | null; created_at: string | null; litres: number | null; cost: number | null; odo_km: number | null;
  station: string | null; km: number | null; litres_per_100km: number | null; birr_per_km: number | null; rate: number | null; rate_kind: string | null;
};
const toFill = (r: FillRow, note: string | null = null): FuelFill => ({
  id: r.id ?? "", busId: r.bus_id ?? "", day: r.filled_on ?? "", createdAt: r.created_at ?? "", litres: Number(r.litres), cost: Number(r.cost), odoKm: r.odo_km,
  station: r.station, note, km: r.km, litresPer100: n(r.litres_per_100km), birrPerKm: n(r.birr_per_km), rate: n(r.rate), rateKind: r.rate_kind as "l100" | "lpd" | null,
});

/** Every fill between two days (inclusive), for the period reports. */
export async function listFillsRange(from: string, to: string): Promise<FuelFill[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (a, b) => supabase.from("tr_fuel_intervals").select(FILL_COLUMNS).gte("filled_on", from).lte("filled_on", to).order("filled_on").order("id").range(a, b),
    50_000,
  );
  return (rows as FillRow[]).map((r) => toFill(r));
}

/** One bus: its newest fills with their notes. */
export async function listBusFills(busId: string, limit = 200): Promise<FuelFill[]> {
  const supabase = await createClient();
  const [fills, notes] = await Promise.all([
    supabase.from("tr_fuel_intervals").select(FILL_COLUMNS).eq("bus_id", busId).order("filled_on", { ascending: false }).order("created_at", { ascending: false }).limit(limit),
    supabase.from("tr_fuel_logs").select("id, note").eq("bus_id", busId).not("note", "is", null).order("filled_on", { ascending: false }).limit(limit),
  ]);
  if (fills.error) throw new Error(fills.error.message);
  // read-ok: the fill is right without its note.
  const noteOf = new Map((notes.data ?? []).map((x) => [x.id, x.note]));
  return (fills.data as FillRow[]).map((r) => toFill(r, noteOf.get(r.id ?? "") ?? null));
}

/** Stations written lately, most used first, to pick from while typing. */
export async function listStations(): Promise<string[]> {
  const supabase = await createClient();
  // read-ok: only suggestions while typing.
  const { data } = await supabase.from("tr_fuel_logs").select("station").not("station", "is", null).order("created_at", { ascending: false }).limit(300);
  const count = new Map<string, number>();
  for (const r of data ?? []) if (r.station) count.set(r.station, (count.get(r.station) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([s]) => s);
}

export async function logFuel(input: { bus: string; litres: number; cost: number; odo: number | null; day: string; station: string; note: string; clientRef: string }): Promise<Result<FuelVerdict>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tr_log_fuel", {
    p_bus: input.bus, p_litres: input.litres, p_cost: input.cost, p_odo: input.odo ?? undefined, p_filled_on: input.day,
    p_station: input.station || undefined, p_note: input.note || undefined, p_client_ref: input.clientRef || undefined,
  });
  return error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: fuelVerdict(data) };
}

export async function fixFuel(input: { id: string; litres: number; cost: number; odo: number | null; station: string; note: string }): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("tr_fix_fuel", {
    p_id: input.id, p_litres: input.litres, p_cost: input.cost, p_odo: input.odo ?? undefined, p_station: input.station || undefined, p_note: input.note || undefined,
  });
  return error ? { ok: false, error: transportErrorKey(error.message) } : { ok: true, data: undefined };
}
