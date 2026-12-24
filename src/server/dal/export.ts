import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** Rows read per request (the API returns at most 1000) and the most read from one table. */
const PAGE = 1000;
export const EXPORT_ROW_CAP = 50_000;

type Table = "profiles" | "tr_routes" | "tr_vehicles" | "tr_drivers" | "tr_departures" | "tr_tickets" | "tr_parcels" | "tr_cash_handovers" | "tr_standby" | "tr_fuel_logs" | "tr_trip_costs" | "tr_charters" | "tr_charter_payments" | "tr_changes_log" | "tr_papers" | "cash_moves";

type Query = {
  order(column: string): Query;
  range(from: number, to: number): PromiseLike<{ data: unknown[] | null; error: { message: string; code?: string } | null }>;
};

export type ExportTable = { rows: Record<string, unknown>[]; truncated: boolean };

export type TenantExportDTO = {
  tenantName: string;
  staff: ExportTable;
  routes: ExportTable;
  vehicles: ExportTable;
  drivers: ExportTable;
  departures: ExportTable;
  tickets: ExportTable;
  parcels: ExportTable;
  handovers: ExportTable;
  standby: ExportTable;
  fuel: ExportTable;
  costs: ExportTable;
  charters: ExportTable;
  charterPayments: ExportTable;
  changes: ExportTable;
  papers: ExportTable;
  cashMoves: ExportTable;
};

export type ExportResult = { ok: true; data: TenantExportDTO } | { ok: false; code: "forbidden" | "generic" };

/**
 * Everything this bus company has in Galmee, for the owner to keep or take elsewhere.
 * Row-level security limits every read to the caller's own business; the owner check is
 * here because the file holds every passenger's and parcel receiver's phone number.
 */
export async function exportTenantData(): Promise<ExportResult> {
  const session = await getSession();
  if (session.profile.role !== "owner") return { ok: false, code: "forbidden" };
  // Read-only, column lists fixed in this file; a loose builder type covers every table alike.
  const db = (await createClient()) as unknown as { from(table: Table): { select(columns: string): Query } };

  async function readAll(table: Table, columns: string, order: string): Promise<ExportTable> {
    // A unique last sort key keeps pages from repeating or skipping rows.
    const keys = order === "id" || !columns.split(", ").includes("id") ? [order] : [order, "id"];
    const sorted = (q: Query) => keys.reduce((acc, k) => acc.order(k), q);
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; from < EXPORT_ROW_CAP; from += PAGE) {
      const to = Math.min(from + PAGE, EXPORT_ROW_CAP) - 1;
      const { data, error } = await sorted(db.from(table).select(columns)).range(from, to);
      if (error) throw new Error(`export_${table}`, { cause: error.code });
      const page = (data ?? []) as unknown as Record<string, unknown>[];
      rows.push(...page);
      if (page.length < to - from + 1) return { rows, truncated: false };
    }
    // Exactly at the cap: one more read tells whether anything was left out.
    const { data, error } = await sorted(db.from(table).select(order)).range(EXPORT_ROW_CAP, EXPORT_ROW_CAP);
    if (error) throw new Error(`export_${table}`);
    return { rows, truncated: (data ?? []).length > 0 };
  }

  try {
    const [staff, routes, vehicles, drivers, departures, tickets, parcels, handovers, standby, fuel, costs, charters, charterPayments, changes, papers, cashMoves] = await Promise.all([
      readAll("profiles", "user_id, full_name", "user_id"),
      readAll("tr_routes", "id, origin, destination, fare, active, created_at", "created_at"),
      readAll("tr_vehicles", "id, plate, name, seats, active, created_at", "created_at"),
      readAll("tr_drivers", "id, name, phone, active, created_at", "created_at"),
      readAll("tr_departures", "id, route_id, vehicle_id, driver_id, departs_at, fare, seats, status, departed_at, arrived_at, created_at", "departs_at"),
      readAll("tr_tickets", "id, departure_id, seat, fare, passenger_name, passenger_phone, method, channel, sold_by, sold_at, client_ref, voided_at, void_reason, check_code, checked_in_at, checked_by", "sold_at"),
      readAll(
        "tr_parcels",
        "id, waybill_no, route_id, departure_id, sender_name, sender_phone, receiver_name, receiver_phone, description, weight_kg, fee, method, status, received_by, sold_at, client_ref, loaded_at, arrived_at, collected_at, cancelled_at, collected_to, collected_by",
        "sold_at",
      ),
      readAll("tr_cash_handovers", "id, day, kind, seller_id, vehicle_id, amount, expected, note, received_by, client_ref, created_at, reversed_at", "created_at"),
      readAll("tr_standby", "id, departure_id, number, fare, passenger_name, passenger_phone, method, sold_by, sold_at, status, ticket_id, seated_at, refunded_at, refunded_by, refund_reason, client_ref", "sold_at"),
      readAll("tr_fuel_logs", "id, filled_on, bus_id, litres, cost, odo_km, station, note, created_by, created_at, updated_at, client_ref", "created_at"),
      readAll("tr_trip_costs", "id, day, kind, amount, paid_from, vehicle_id, departure_id, note, created_by, created_at, voided_at, void_reason, client_ref", "created_at"),
      readAll("tr_charters", "id, number, customer_name, customer_phone, pickup, destination, starts_at, ends_at, vehicle_id, driver_id, price, paid_total, balance, status, note, cancel_reason, created_by, created_at, client_ref", "number"),
      readAll("tr_charter_payments", "id, charter_id, amount, method, reverses_id, reason, created_by, created_at, client_ref", "created_at"),
      readAll("tr_changes_log", "id, kind, departure_id, ticket_id, reason, was, became, created_by, created_at", "created_at"),
      readAll("tr_papers", "id, vehicle_id, driver_id, kind, label, number, expires_on, active, created_by, created_at, updated_at", "created_at"),
      readAll("cash_moves", "id, business_date, kind, category, amount, method, note, created_by, created_by_name, created_at, voided_at, void_reason, client_ref", "created_at"),
    ]);
    return { ok: true, data: { tenantName: session.tenant.name, staff, routes, vehicles, drivers, departures, tickets, parcels, handovers, standby, fuel, costs, charters, charterPayments, changes, papers, cashMoves } };
  } catch {
    return { ok: false, code: "generic" };
  }
}
