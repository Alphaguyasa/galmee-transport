import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import { transportErrorKey } from "@/lib/transport-errors";
import { addDays } from "@/lib/day";
import { PARCEL_BUCKET } from "@/lib/parcel-photo";
import { parseParcelSearch } from "@/lib/parcel-search";
import { readByIds, readPages } from "@/lib/read-pages";
import { parseTicketSearch, ticketFilter } from "@/lib/ticket-search";
import { shortHistory, type DayLine, type ShortHistoryRow } from "@/lib/short-history";

export type PayMethod = Database["public"]["Enums"]["pay_method"];

export type Result<T = void> = { ok: true; data: T } | { ok: false; error: string };

// Typed by the generated database types (core, tr_* and staff_* objects); rows are mapped to the DTOs below.
const db = createClient;

function failure(message: string | undefined): Result<never> {
  return { ok: false, error: transportErrorKey(message) };
}

export type RouteDTO = { id: string; origin: string; destination: string; fare: number; active: boolean };
export type VehicleDTO = { id: string; plate: string; name: string | null; seats: number; active: boolean };
export type DriverDTO = { id: string; name: string; phone: string | null; active: boolean };

export type DepartureStatus = "scheduled" | "boarding" | "departed" | "arrived" | "cancelled";
export type DepartureDTO = {
  id: string;
  origin: string;
  destination: string;
  routeId: string;
  vehicle: string;
  vehicleId: string;
  driver: string | null;
  driverId: string | null;
  departsAt: string;
  fare: number;
  seats: number;
  sold: number;
  /** Tickets checked at the door so far. */
  checked: number;
  status: DepartureStatus;
};

const DEPARTURE_COLUMNS =
  "id, route_id, vehicle_id, driver_id, departs_at, fare, seats, status, tr_routes(origin, destination), tr_vehicles(plate, name), tr_drivers(name)";

type DepartureRow = {
  id: string; route_id: string; vehicle_id: string; driver_id: string | null; departs_at: string; fare: number; seats: number; status: DepartureStatus;
  tr_routes: { origin: string; destination: string };
  tr_vehicles: { plate: string; name: string | null };
  tr_drivers: { name: string } | null;
};

function toDeparture(r: DepartureRow, sold: number, checked: number): DepartureDTO {
  return {
    id: r.id, routeId: r.route_id, vehicleId: r.vehicle_id, origin: r.tr_routes.origin, destination: r.tr_routes.destination,
    vehicle: r.tr_vehicles.name ?? r.tr_vehicles.plate, driver: r.tr_drivers?.name ?? null, driverId: r.driver_id,
    departsAt: r.departs_at, fare: r.fare, seats: r.seats, sold, checked, status: r.status,
  };
}

/** The most tickets one report reads: far more than a big company sells in a report period. */
const REPORT_CAP = 200_000;

/** The same departures with the seats sold and checked on each. */
async function withSold(supabase: Awaited<ReturnType<typeof db>>, rows: DepartureRow[]): Promise<DepartureDTO[]> {
  if (rows.length === 0) return [];
  const tickets = await readByIds(
    rows.map((r) => r.id),
    (some, from, to) => supabase.from("tr_tickets").select("departure_id, checked_in_at").in("departure_id", some).is("voided_at", null).order("id").range(from, to),
  );
  const sold = new Map<string, number>();
  const checked = new Map<string, number>();
  for (const t of tickets) {
    sold.set(t.departure_id, (sold.get(t.departure_id) ?? 0) + 1);
    if (t.checked_in_at) checked.set(t.departure_id, (checked.get(t.departure_id) ?? 0) + 1);
  }
  return rows.map((r) => toDeparture(r, sold.get(r.id) ?? 0, checked.get(r.id) ?? 0));
}

/** Departures leaving on a day (Addis time), earliest first, with seats sold. */
export async function listBoard(day: string): Promise<DepartureDTO[]> {
  const supabase = await db();
  const { data, error } = await supabase.from("tr_departures").select(DEPARTURE_COLUMNS).eq("departs_day", day).order("departs_at");
  if (error) throw new Error("read_failed");
  return withSold(supabase, (data ?? []) as unknown as DepartureRow[]);
}

/** The next buses of a route that still have a seat, soonest first: where to send the passengers a full bus cannot take. */
export async function listNextWithSeats(routeId: string, now: string, exceptId: string, show = 3): Promise<DepartureDTO[]> {
  const supabase = await db();
  const { data, error } = await supabase
    .from("tr_departures").select(DEPARTURE_COLUMNS).eq("route_id", routeId).in("status", ["scheduled", "boarding"]).neq("id", exceptId).gte("departs_at", now).order("departs_at").limit(20);
  if (error) throw new Error("read_failed");
  return (await withSold(supabase, (data ?? []) as unknown as DepartureRow[])).filter((d) => d.sold < d.seats).slice(0, show);
}

/** Departures leaving between two days (Addis days, inclusive) with seats sold, for the departure-times report. */
export async function listDeparturesRange(from: string, to: string): Promise<{ routeId: string; origin: string; destination: string; departsAt: string; seats: number; sold: number; status: DepartureStatus }[]> {
  const supabase = await db();
  const [deps, tickets] = await Promise.all([
    readPages(
      (a, b) => supabase.from("tr_departures").select(DEPARTURE_COLUMNS).gte("departs_day", from).lte("departs_day", to).order("departs_at").order("id").range(a, b),
      20_000,
    ),
    readPages(
      (a, b) =>
        supabase
          .from("tr_tickets")
          .select("departure_id, tr_departures!inner(departs_day)")
          .gte("tr_departures.departs_day", from)
          .lte("tr_departures.departs_day", to)
          .is("voided_at", null)
          .order("id")
          .range(a, b),
      REPORT_CAP,
    ),
  ]);
  const sold = new Map<string, number>();
  for (const t of tickets.rows) sold.set(t.departure_id, (sold.get(t.departure_id) ?? 0) + 1);
  return (deps.rows as unknown as DepartureRow[]).map((r) => ({
    routeId: r.route_id, origin: r.tr_routes.origin, destination: r.tr_routes.destination, departsAt: r.departs_at,
    seats: r.seats, sold: sold.get(r.id) ?? 0, status: r.status,
  }));
}

/** Tickets with a passenger phone sold since `fromDay` (voided ones left out), for the regular passengers list. */
export async function listPassengerTickets(fromDay: string): Promise<{ phone: string | null; name: string | null; route: string; departsAt: string; fare: number }[]> {
  const supabase = await db();
  const { rows: data } = await readPages(
    (a, b) =>
      supabase
        .from("tr_tickets")
        .select("passenger_phone, passenger_name, fare, tr_departures!inner(departs_at, tr_routes(origin, destination))")
        .not("passenger_phone", "is", null)
        .gte("sold_day", fromDay)
        .is("voided_at", null)
        .order("id")
        .range(a, b),
    REPORT_CAP,
  );
  type Row = { passenger_phone: string | null; passenger_name: string | null; fare: number; tr_departures: { departs_at: string; tr_routes: { origin: string; destination: string } | null } };
  return (data as unknown as Row[]).map((r) => ({
    phone: r.passenger_phone,
    name: r.passenger_name,
    route: r.tr_departures.tr_routes ? `${r.tr_departures.tr_routes.origin} → ${r.tr_departures.tr_routes.destination}` : "",
    departsAt: r.tr_departures.departs_at,
    fare: Number(r.fare),
  }));
}

export type VoidedTicketDTO = { id: string; seat: number; fare: number; reason: string | null; voidedAt: string; voidedBy: string; soldBy: string; route: string; departsAt: string };

/**
 * Tickets sold between two days (inclusive) for the voids review: every ticket's seller, fare and
 * whether it was voided, plus the voided ones in full with names, newest void first.
 */
export async function listVoidReview(from: string, to: string): Promise<{ tickets: { soldBy: string | null; fare: number; voided: boolean }[]; voided: VoidedTicketDTO[]; names: Map<string, string> }> {
  const supabase = await db();
  const { rows: data } = await readPages(
    (a, b) =>
      supabase
        .from("tr_tickets")
        .select("id, seat, fare, sold_by, voided_at, voided_by, void_reason, tr_departures(departs_at, tr_routes(origin, destination))")
        .gte("sold_day", from)
        .lte("sold_day", to)
        .order("id")
        .range(a, b),
    REPORT_CAP,
  );
  type Row = {
    id: string; seat: number; fare: number; sold_by: string | null; voided_at: string | null; voided_by: string | null; void_reason: string | null;
    tr_departures: { departs_at: string; tr_routes: { origin: string; destination: string } | null } | null;
  };
  const rows = data as unknown as Row[];
  const ids = [...new Set(rows.flatMap((r) => [r.sold_by, r.voided_by].filter((x): x is string => !!x)))];
  const { data: people } = ids.length ? await supabase.from("profiles").select("user_id, full_name").in("user_id", ids) : { data: [] };
  const names = new Map(((people ?? []) as { user_id: string; full_name: string }[]).map((p) => [p.user_id, p.full_name]));
  const voided = rows
    .filter((r) => r.voided_at)
    .sort((a, b) => Date.parse(b.voided_at as string) - Date.parse(a.voided_at as string))
    .map((r) => ({
      id: r.id, seat: r.seat, fare: Number(r.fare), reason: r.void_reason, voidedAt: r.voided_at as string,
      voidedBy: r.voided_by ? (names.get(r.voided_by) ?? "") : "", soldBy: r.sold_by ? (names.get(r.sold_by) ?? "") : "",
      route: r.tr_departures?.tr_routes ? `${r.tr_departures.tr_routes.origin} → ${r.tr_departures.tr_routes.destination}` : "",
      departsAt: r.tr_departures?.departs_at ?? r.voided_at as string,
    }));
  return { tickets: rows.map((r) => ({ soldBy: r.sold_by, fare: Number(r.fare), voided: r.voided_at !== null })), voided, names };
}

/** Departures between two days (inclusive) with their driver and recorded times, for the driver days report. */
export async function listDriverTrips(from: string, to: string): Promise<{ driverId: string | null; driver: string | null; day: string; departsAt: string; departedAt: string | null; arrivedAt: string | null; status: string }[]> {
  const supabase = await db();
  const { rows: data } = await readPages(
    (a, b) =>
      supabase
        .from("tr_departures")
        .select("driver_id, departs_day, departs_at, departed_at, arrived_at, status, tr_drivers(name)")
        .gte("departs_day", from)
        .lte("departs_day", to)
        .not("driver_id", "is", null)
        .order("departs_at")
        .order("id")
        .range(a, b),
    20_000,
  );
  type Row = { driver_id: string | null; departs_day: string; departs_at: string; departed_at: string | null; arrived_at: string | null; status: string; tr_drivers: { name: string } | null };
  return (data as unknown as Row[]).map((r) => ({
    driverId: r.driver_id, driver: r.tr_drivers?.name ?? null, day: r.departs_day, departsAt: r.departs_at,
    departedAt: r.departed_at, arrivedAt: r.arrived_at, status: r.status,
  }));
}

/** Recorded departure and arrival times between two days, for how long each route usually takes. */
export async function listTimedTrips(from: string, to: string): Promise<{ routeId: string; departedAt: string | null; arrivedAt: string | null }[]> {
  const supabase = await db();
  const { rows } = await readPages(
    (a, b) =>
      supabase.from("tr_departures").select("route_id, departed_at, arrived_at").gte("departs_day", from).lte("departs_day", to).eq("status", "arrived").order("departs_at").order("id").range(a, b),
    5_000,
  );
  return rows.map((r) => ({ routeId: r.route_id, departedAt: r.departed_at, arrivedAt: r.arrived_at }));
}

export type TicketDTO = { id: string; seat: number; phone: string | null; name: string | null; method: string; channel: "office" | "onboard"; fare: number; code: string | null; checkedAt: string | null };

export async function getDeparture(id: string): Promise<{ departure: DepartureDTO; tickets: TicketDTO[] } | null> {
  const supabase = await db();
  const { data, error } = await supabase.from("tr_departures").select(DEPARTURE_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error("read_failed");
  if (!data) return null;
  const { data: rows, error: ticketsError } = await supabase
    .from("tr_tickets").select("id, seat, passenger_phone, passenger_name, method, channel, fare, check_code, checked_in_at")
    .eq("departure_id", id).is("voided_at", null).order("seat");
  // Without its tickets a bus would look empty and every sold seat free.
  if (ticketsError) throw new Error("read_failed");
  const tickets = ((rows ?? []) as { id: string; seat: number; passenger_phone: string | null; passenger_name: string | null; method: string; channel: "office" | "onboard"; fare: number; check_code: string | null; checked_in_at: string | null }[]).map((t) => ({
    id: t.id, seat: t.seat, phone: t.passenger_phone, name: t.passenger_name, method: t.method, channel: t.channel, fare: t.fare, code: t.check_code, checkedAt: t.checked_in_at,
  }));
  return { departure: toDeparture(data as unknown as DepartureRow, tickets.length, tickets.filter((t) => t.checkedAt).length), tickets };
}

export type FoundTicketDTO = {
  id: string; departureId: string; seat: number; name: string | null; phone: string | null; fare: number; method: string; code: string | null; checkedAt: string | null;
  voidedAt: string | null; voidReason: string | null; origin: string; destination: string; departsAt: string; bus: string; status: DepartureStatus;
};

const FOUND_SHOWN = 60;

/** Tickets for trips from `fromDay` on, by code, phone or name; voided ones too, so the window can explain them. Null when there is nothing to look for. */
export async function findTickets(query: string, fromDay: string): Promise<{ tickets: FoundTicketDTO[]; more: boolean } | null> {
  const search = parseTicketSearch(query);
  if (!search) return null;
  const supabase = await db();
  const { rows, capped } = await readPages(
    (from, to) =>
      supabase
        .from("tr_tickets")
        .select(
          "id, departure_id, seat, passenger_name, passenger_phone, fare, method, check_code, checked_in_at, voided_at, void_reason, tr_departures!inner(departs_at, departs_day, status, tr_routes(origin, destination), tr_vehicles(plate, name))",
        )
        .gte("tr_departures.departs_day", fromDay)
        .or(ticketFilter(search))
        .order("sold_at", { ascending: false })
        .order("id")
        .range(from, to),
    FOUND_SHOWN,
  );
  type Row = {
    id: string; departure_id: string; seat: number; passenger_name: string | null; passenger_phone: string | null; fare: number; method: string; check_code: string | null;
    checked_in_at: string | null; voided_at: string | null; void_reason: string | null;
    tr_departures: { departs_at: string; status: DepartureStatus; tr_routes: { origin: string; destination: string } | null; tr_vehicles: { plate: string; name: string | null } | null };
  };
  const tickets = (rows as unknown as Row[]).map((r): FoundTicketDTO => ({
    id: r.id, departureId: r.departure_id, seat: r.seat, name: r.passenger_name, phone: r.passenger_phone, fare: Number(r.fare), method: r.method, code: r.check_code,
    checkedAt: r.checked_in_at, voidedAt: r.voided_at, voidReason: r.void_reason, origin: r.tr_departures.tr_routes?.origin ?? "", destination: r.tr_departures.tr_routes?.destination ?? "",
    departsAt: r.tr_departures.departs_at, bus: r.tr_departures.tr_vehicles?.name ?? r.tr_departures.tr_vehicles?.plate ?? "", status: r.tr_departures.status,
  }));
  return { tickets, more: capped };
}

/** Parcels loaded on a departure (cancelled ones left out): fee and how it was paid. */
export async function listDepartureParcels(departureId: string): Promise<{ fee: number; method: string }[]> {
  const supabase = await db();
  const { data, error } = await supabase.from("tr_parcels").select("fee, method, status").eq("departure_id", departureId).neq("status", "cancelled");
  if (error) throw new Error("read_failed");
  return ((data ?? []) as { fee: number; method: string }[]).map((p) => ({ fee: Number(p.fee), method: p.method }));
}

/** Parcels received for a route and not yet loaded on a bus, oldest first, for loading at boarding. */
export async function listParcelsToLoad(routeId: string): Promise<{ id: string; waybillNo: number; receiverName: string; description: string; weight: number | null }[]> {
  const supabase = await db();
  // Never cut: old parcels nobody loaded stay on top, and today's must still be on the list.
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("tr_parcels")
        .select("id, waybill_no, receiver_name, description, weight_kg")
        .eq("route_id", routeId)
        .eq("status", "received")
        .order("sold_at")
        .order("id")
        .range(from, to),
    10_000,
  );
  type Row = { id: string; waybill_no: number; receiver_name: string; description: string; weight_kg: number | null };
  return (rows as Row[]).map((r) => ({ id: r.id, waybillNo: r.waybill_no, receiverName: r.receiver_name, description: r.description, weight: r.weight_kg }));
}

export async function sellTicket(input: {
  departure: string; seat: number; phone: string; name: string; method: PayMethod; channel: string; clientRef: string;
}): Promise<Result<string>> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("tr_sell_ticket", {
    p_departure: input.departure, p_seat: input.seat, p_phone: input.phone || undefined, p_name: input.name || undefined,
    p_method: input.method, p_channel: input.channel, p_client_ref: input.clientRef || undefined,
  });
  return error ? failure(error.message) : { ok: true, data: data as string };
}

export async function voidTicket(ticket: string, reason: string): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase.rpc("tr_void_ticket", { p_ticket: ticket, p_reason: reason });
  return error ? failure(error.message) : { ok: true, data: undefined };
}

export async function setDepartureStatus(departure: string, status: string): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase.rpc("tr_set_departure_status", { p_departure: departure, p_status: status });
  return error ? failure(error.message) : { ok: true, data: undefined };
}

export async function scheduleDeparture(input: { route: string; vehicle: string; driver: string; departsAt: string; fare: number | null }): Promise<Result<string>> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("tr_schedule_departure", {
    p_route: input.route, p_vehicle: input.vehicle, p_departs_at: input.departsAt, p_driver: input.driver || undefined, p_fare: input.fare ?? undefined,
  });
  return error ? failure(error.message) : { ok: true, data: data as string };
}

export async function listSetup(): Promise<{ routes: RouteDTO[]; vehicles: VehicleDTO[]; drivers: DriverDTO[] }> {
  const supabase = await db();
  const [routes, vehicles, drivers] = await Promise.all([
    supabase.from("tr_routes").select("id, origin, destination, fare, active").order("origin").order("destination"),
    supabase.from("tr_vehicles").select("id, plate, name, seats, active").order("plate"),
    supabase.from("tr_drivers").select("id, name, phone, active").order("name"),
  ]);
  // An empty Setup and one that could not be read are not the same thing.
  if (routes.error || vehicles.error || drivers.error) throw new Error("read_failed");
  return {
    routes: (routes.data ?? []) as RouteDTO[],
    vehicles: (vehicles.data ?? []) as VehicleDTO[],
    drivers: (drivers.data ?? []) as DriverDTO[],
  };
}

function insertFailure(error: { code?: string; message?: string }, duplicate: string): Result<never> {
  if (error.code === "23505") return { ok: false, error: duplicate };
  if (error.code === "42501") return { ok: false, error: "not_allowed" };
  return failure(error.message);
}

/** RLS hides a row from someone who may not change it, so "no row changed" is an answer too. */
const changed = (r: { data: unknown; error: { code?: string; message?: string } | null }, duplicate: string): Result =>
  r.error ? insertFailure(r.error, duplicate) : r.data ? { ok: true, data: undefined } : { ok: false, error: "not_allowed" };

/** A new fare counts for departures planned from now on; those already on the board keep theirs. */
export async function updateRoute({ id, ...input }: { id: string; origin: string; destination: string; fare: number }): Promise<Result> {
  const supabase = await db();
  return changed(await supabase.from("tr_routes").update(input).eq("id", id).select("id").maybeSingle(), "route_exists");
}

export async function updateVehicle(input: { id: string; plate: string; name: string; seats: number }): Promise<Result> {
  const supabase = await db();
  return changed(await supabase.from("tr_vehicles").update({ plate: input.plate, name: input.name || null, seats: input.seats }).eq("id", input.id).select("id").maybeSingle(), "plate_taken");
}

export async function updateDriver(input: { id: string; name: string; phone: string }): Promise<Result> {
  const supabase = await db();
  return changed(await supabase.from("tr_drivers").update({ name: input.name, phone: input.phone || null }).eq("id", input.id).select("id").maybeSingle(), "driver_exists");
}

/** A route, bus or driver no longer used is not offered for new departures; everything recorded with it stays. */
export async function setSetupActive(kind: "route" | "vehicle" | "driver", id: string, active: boolean): Promise<Result> {
  const supabase = await db();
  const table = ({ route: "tr_routes", vehicle: "tr_vehicles", driver: "tr_drivers" } as const)[kind];
  return changed(await supabase.from(table).update({ active }).eq("id", id).select("id").maybeSingle(), "generic");
}

export async function addRoute(input: { origin: string; destination: string; fare: number }): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase.from("tr_routes").insert(input);
  return error ? insertFailure(error, "route_exists") : { ok: true, data: undefined };
}

export async function addVehicle(input: { plate: string; name: string; seats: number }): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase.from("tr_vehicles").insert({ plate: input.plate, name: input.name || undefined, seats: input.seats });
  return error ? insertFailure(error, "plate_taken") : { ok: true, data: undefined };
}

export async function addDriver(input: { name: string; phone: string }): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase.from("tr_drivers").insert({ name: input.name, phone: input.phone || undefined });
  return error ? insertFailure(error, "driver_exists") : { ok: true, data: undefined };
}

export type ParcelStatus = "received" | "loaded" | "arrived" | "collected" | "cancelled";
export type ParcelDTO = {
  id: string; waybillNo: number; routeId: string; origin: string; destination: string; senderName: string; receiverName: string;
  receiverPhone: string; description: string; fee: number; status: ParcelStatus; soldAt: string; arrivedAt: string | null;
};

const PARCELS_SHOWN = 60;

/** Newest parcels (or a search), sixty unless `all`; with `waitingOnly` every arrived parcel not yet collected, longest waiting first. */
export async function listParcels(query: string, { waitingOnly = false, all = false } = {}): Promise<{ parcels: ParcelDTO[]; more: boolean }> {
  const supabase = await db();
  let builder = supabase
    .from("tr_parcels")
    .select("id, waybill_no, route_id, sender_name, receiver_name, receiver_phone, description, fee, status, sold_at, arrived_at, tr_routes(origin, destination)");
  if (waitingOnly) builder = builder.eq("status", "arrived");
  if (query) {
    const search = parseParcelSearch(query);
    if (!search) return { parcels: [], more: false };
    if (search.by === "waybill") builder = builder.eq("waybill_no", search.no);
    else {
      // The parser leaves no quotes, commas or wildcards in `like`, so it cannot add a filter of its own.
      const [columns, like] = search.by === "phone" ? [["receiver_phone", "sender_phone"], search.digits] : [["receiver_name", "sender_name"], search.name];
      builder = builder.or(columns.map((c) => `${c}.ilike."%${like}%"`).join(","));
    }
  }
  const sorted = waitingOnly ? builder.order("arrived_at", { ascending: true }).order("id") : builder.order("waybill_no", { ascending: false });
  const { rows, capped } = await readPages((from, to) => sorted.range(from, to), waitingOnly || all ? 20_000 : PARCELS_SHOWN);
  type Row = { id: string; waybill_no: number; route_id: string; sender_name: string; receiver_name: string; receiver_phone: string; description: string; fee: number; status: ParcelStatus; sold_at: string; arrived_at: string | null; tr_routes: { origin: string; destination: string } };
  const parcels = (rows as unknown as Row[]).map((r): ParcelDTO => ({
    id: r.id, waybillNo: r.waybill_no, routeId: r.route_id, origin: r.tr_routes.origin, destination: r.tr_routes.destination,
    senderName: r.sender_name, receiverName: r.receiver_name, receiverPhone: r.receiver_phone, description: r.description,
    fee: r.fee, status: r.status, soldAt: r.sold_at, arrivedAt: r.arrived_at,
  }));
  return { parcels, more: capped };
}

export type ParcelSlipDTO = ParcelDTO & {
  senderPhone: string | null; weight: number | null; method: "cash" | "telebirr" | "cbe_birr" | "bank";
  loadedAt: string | null; collectedAt: string | null; cancelledAt: string | null;
  /** The bus it went on. */
  bus: string | null; receivedBy: string | null; photoPath: string | null;
  /** Who took it at the end, and who gave it out. Older parcels have no name. */
  collectedTo: string | null; collectedBy: string | null;
};

/** One parcel with everything its page and its paper waybill show (RLS keeps it to this company). */
export async function getParcel(id: string): Promise<ParcelSlipDTO | null> {
  const supabase = await db();
  const { data, error } = await supabase
    .from("tr_parcels")
    .select(
      "id, waybill_no, route_id, departure_id, sender_name, sender_phone, receiver_name, receiver_phone, description, weight_kg, fee, method, status, sold_at, loaded_at, arrived_at, collected_at, cancelled_at, received_by, collected_by, collected_to, photo_path, tr_routes(origin, destination)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("read_failed");
  if (!data) return null;
  const r = data;
  // Names and the bus only explain the steps; the parcel shows without them too.
  const [people, bus] = await Promise.all([
    supabase.from("profiles").select("user_id, full_name").in("user_id", [r.received_by, r.collected_by].filter((v): v is string => v !== null)),
    r.departure_id ? supabase.from("tr_departures").select("tr_vehicles(plate)").eq("id", r.departure_id).maybeSingle() : null,
  ]);
  // read-ok: only the names beside the figures; a line without one stays right.
  const names = new Map((people.data ?? []).map((p) => [p.user_id, p.full_name]));
  return {
    id: r.id, waybillNo: r.waybill_no, routeId: r.route_id, origin: r.tr_routes?.origin ?? "", destination: r.tr_routes?.destination ?? "",
    senderName: r.sender_name, senderPhone: r.sender_phone, receiverName: r.receiver_name, receiverPhone: r.receiver_phone,
    description: r.description, weight: r.weight_kg, fee: r.fee, method: r.method as ParcelSlipDTO["method"], status: r.status as ParcelStatus,
    soldAt: r.sold_at, loadedAt: r.loaded_at, arrivedAt: r.arrived_at, collectedAt: r.collected_at, cancelledAt: r.cancelled_at,
    bus: bus?.data?.tr_vehicles?.plate ?? null, receivedBy: names.get(r.received_by) ?? null, photoPath: r.photo_path,
    collectedTo: r.collected_to, collectedBy: r.collected_by ? (names.get(r.collected_by) ?? null) : null,
  };
}

/** A link to the photo that works for an hour: long enough to compare it at the counter. */
export async function parcelPhotoUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const supabase = await db();
  // read-ok: without a link the parcel shows no photo, and says so.
  const { data } = await supabase.storage.from(PARCEL_BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

export async function collectParcel(parcel: string, to: string): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase.rpc("tr_collect_parcel", { p_parcel: parcel, p_to: to });
  return error ? failure(error.message) : { ok: true, data: undefined };
}

export async function registerParcel(input: {
  route: string; senderName: string; senderPhone: string; receiverName: string; receiverPhone: string;
  description: string; weight: number | null; fee: number; method: PayMethod; clientRef: string;
}): Promise<Result<string>> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("tr_register_parcel", {
    p_route: input.route, p_sender_name: input.senderName, p_sender_phone: input.senderPhone || undefined,
    p_receiver_name: input.receiverName, p_receiver_phone: input.receiverPhone, p_description: input.description,
    p_weight: input.weight ?? undefined, p_fee: input.fee, p_method: input.method, p_client_ref: input.clientRef || undefined,
  });
  return error ? failure(error.message) : { ok: true, data: data as string };
}

export async function setParcelStatus(parcel: string, status: string, departure: string): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase.rpc("tr_set_parcel_status", { p_parcel: parcel, p_status: status, p_departure: departure || undefined });
  return error ? failure(error.message) : { ok: true, data: undefined };
}

export type ReconcileRow = {
  kind: "seller" | "vehicle"; sellerId: string | null; vehicleId: string | null; label: string;
  tickets: number; parcels: number; sold: number; expected: number; handed: number; short: number;
};

export async function reconcile(day: string): Promise<ReconcileRow[]> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("tr_reconcile", { p_day: day });
  if (error) throw new Error("read_failed");
  type Row = { kind: "seller" | "vehicle"; seller_id: string | null; vehicle_id: string | null; label: string; tickets: number; parcels: number; sold: number; expected: number; handed: number; short: number };
  return ((data ?? []) as Row[]).map((r) => ({
    kind: r.kind, sellerId: r.seller_id, vehicleId: r.vehicle_id, label: r.label, tickets: Number(r.tickets), parcels: Number(r.parcels),
    sold: Number(r.sold), expected: Number(r.expected), handed: Number(r.handed), short: Number(r.short),
  }));
}

export type HandoverDTO = { id: string; kind: "seller" | "vehicle"; amount: number; expected: number; note: string | null; createdAt: string; reversed: boolean; who: string };

export async function listHandovers(day: string): Promise<HandoverDTO[]> {
  const supabase = await db();
  const { data, error } = await supabase
    .from("tr_cash_handovers")
    .select("id, kind, amount, expected, note, created_at, reversed_at, seller_id, tr_vehicles(plate, name)")
    .eq("day", day)
    .order("created_at", { ascending: false });
  if (error) throw new Error("read_failed");
  type Row = { id: string; kind: "seller" | "vehicle"; amount: number; expected: number; note: string | null; created_at: string; reversed_at: string | null; seller_id: string | null; tr_vehicles: { plate: string; name: string | null } | null };
  const rows = data as unknown as Row[];
  const ids = [...new Set(rows.flatMap((r) => (r.seller_id ? [r.seller_id] : [])))];
  const { data: people } = ids.length ? await supabase.from("profiles").select("user_id, full_name").in("user_id", ids) : { data: [] };
  const names = new Map(((people ?? []) as { user_id: string; full_name: string }[]).map((p) => [p.user_id, p.full_name]));
  return rows.map((r) => ({
    id: r.id, kind: r.kind, amount: r.amount, expected: r.expected, note: r.note, createdAt: r.created_at, reversed: r.reversed_at !== null,
    who: r.seller_id ? (names.get(r.seller_id) ?? "") : (r.tr_vehicles?.name ?? r.tr_vehicles?.plate ?? ""),
  }));
}

export async function recordHandover(input: { day: string; kind: string; subject: string; amount: number; note: string; clientRef: string }): Promise<Result<string>> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("tr_record_handover", {
    p_day: input.day, p_kind: input.kind, p_amount: input.amount,
    p_seller: input.kind === "seller" ? input.subject : undefined,
    p_vehicle: input.kind === "vehicle" ? input.subject : undefined,
    p_note: input.note || undefined, p_client_ref: input.clientRef || undefined,
  });
  return error ? failure(error.message) : { ok: true, data: data as string };
}

export async function reverseHandover(handover: string): Promise<Result> {
  const supabase = await db();
  const { error } = await supabase.rpc("tr_reverse_handover", { p_handover: handover });
  return error ? failure(error.message) : { ok: true, data: undefined };
}

export type RouteReportRow = { routeId: string; origin: string; destination: string; departures: number; seats: number; tickets: number; ticketTotal: number; parcels: number; parcelTotal: number };

export async function routeReport(day: string): Promise<RouteReportRow[]> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("tr_route_report", { p_day: day });
  if (error) throw new Error("read_failed");
  return toRouteRows(data);
}

function toRouteRows(data: unknown): RouteReportRow[] {
  type Row = { route_id: string; origin: string; destination: string; departures: number; seats: number; tickets: number; ticket_total: number; parcels: number; parcel_total: number };
  return ((data ?? []) as Row[]).map((r) => ({
    routeId: r.route_id, origin: r.origin, destination: r.destination, departures: Number(r.departures), seats: Number(r.seats),
    tickets: Number(r.tickets), ticketTotal: Number(r.ticket_total), parcels: Number(r.parcels), parcelTotal: Number(r.parcel_total),
  }));
}

/** Per-route totals for an inclusive date range (managers only; the RPC refuses staff). */
export async function routeReportRange(from: string, to: string): Promise<RouteReportRow[]> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("tr_route_report_range", { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return toRouteRows(data);
}

export type BusReportRow = { vehicleId: string; plate: string; name: string | null; departures: number; seats: number; tickets: number; ticketTotal: number; onboardCash: number };

/** Per-bus totals for an inclusive date range, busiest first. */
export async function busReportRange(from: string, to: string): Promise<BusReportRow[]> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("tr_bus_report_range", { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  type Row = { vehicle_id: string; plate: string; name: string | null; departures: number; seats: number; tickets: number; ticket_total: number; onboard_cash: number };
  return ((data ?? []) as Row[]).map((r) => ({
    vehicleId: r.vehicle_id, plate: r.plate, name: r.name, departures: Number(r.departures), seats: Number(r.seats),
    tickets: Number(r.tickets), ticketTotal: Number(r.ticket_total), onboardCash: Number(r.onboard_cash),
  }));
}

/** Shortage history over the last `days` days (today included), from each day's reconciliation. Owner and manager (the RPC checks). */
export async function getShortHistory(today: string, days: number): Promise<ShortHistoryRow[]> {
  const dates = Array.from({ length: days }, (_, i) => addDays(today, -i));
  const lines: DayLine[] = [];
  for (let i = 0; i < dates.length; i += 7) {
    const batch = await Promise.all(dates.slice(i, i + 7).map(async (day) => ({ day, rows: await reconcile(day) })));
    for (const { day, rows } of batch) {
      for (const r of rows) {
        const id = r.kind === "seller" ? r.sellerId : r.vehicleId;
        if (id) lines.push({ day, kind: r.kind, id, label: r.label, expected: r.expected, handed: r.handed, short: r.short });
      }
    }
  }
  return shortHistory(lines);
}
