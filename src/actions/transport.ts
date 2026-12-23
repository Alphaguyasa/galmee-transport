"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import * as dal from "@/server/dal/transport";
import { planCopy } from "@/lib/copy-departures";
import { addisTime, addisToday } from "@/lib/day";
import { repeatDays, repeatResult } from "@/lib/repeat-departure";
import { IMPORT_KINDS, MAX_IMPORT_CHARS, planSetupImport, type BusRow, type DriverRow, type ImportKind, type RouteRow } from "@/lib/setup-import";
import { getSession, getUserId } from "@/server/dal/session";
import {
  daySchema,
  departureSchema,
  departureStatusSchema,
  driverSchema,
  formToObject,
  handoverSchema,
  collectParcelSchema,
  parcelSchema,
  parcelStatusSchema,
  reverseHandoverSchema,
  routeSchema,
  saleSchema,
  vehicleSchema,
  voidSchema,
} from "@/server/validation";

/** `error` is a key in the `errors` message namespace. */
export type ActionState = { /** Where to go once it is done. */ next?: string; error?: string; done?: boolean } | undefined;

// Server Actions are public endpoints: every one checks the login and validates; the RPCs re-check tenant and role.
async function requireLogin() {
  if (!(await getUserId())) redirect("/login");
}

async function requireManager(): Promise<ActionState> {
  await requireLogin();
  const { profile } = await getSession();
  return profile.role === "staff" ? { error: "not_allowed" } : undefined;
}

export async function sellTicketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = saleSchema.safeParse(formToObject(formData, ["departure", "seat", "phone", "name", "method", "channel", "clientRef"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  const result = await dal.sellTicket(parsed.data);
  if (!result.ok) return { error: result.error };
  revalidatePath("/");
  revalidatePath(`/departures/${parsed.data.departure}`);
  redirect(`/departures/${parsed.data.departure}?sold=${parsed.data.seat}`);
}

export async function voidTicketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = voidSchema.safeParse(formToObject(formData, ["ticket", "departure", "reason"]));
  if (!parsed.success) return { error: "form" };
  const result = await dal.voidTicket(parsed.data.ticket, parsed.data.reason);
  if (!result.ok) return { error: result.error };
  revalidatePath("/");
  revalidatePath(`/departures/${parsed.data.departure}`);
  return { done: true };
}

export async function setDepartureStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = departureStatusSchema.safeParse(formToObject(formData, ["departure", "status"]));
  if (!parsed.success) return { error: "form" };
  // Cancelling a departure is for the owner and managers (the RPC checks the same).
  if (parsed.data.status === "cancelled") {
    const denied = await requireManager();
    if (denied) return denied;
  }
  const result = await dal.setDepartureStatus(parsed.data.departure, parsed.data.status);
  if (!result.ok) return { error: result.error };
  revalidatePath("/");
  revalidatePath("/parcels");
  revalidatePath(`/departures/${parsed.data.departure}`);
  return { done: true };
}

export async function scheduleDepartureAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = departureSchema.safeParse(formToObject(formData, ["route", "vehicle", "driver", "day", "time", "fare", "repeat"]));
  if (!parsed.success) return { error: "form" };
  const { route, vehicle, driver, day, time, fare, repeat } = parsed.data;
  const schedule = (on: string) => dal.scheduleDeparture({ route, vehicle, driver, departsAt: `${on}T${time}:00+03:00`, fare: fare === "" ? null : fare });
  if (repeat === 0) {
    const result = await schedule(day);
    if (!result.ok) return { error: result.error };
    revalidatePath("/");
    redirect(`/departures/${result.data}`);
  }
  const results: dal.Result<string>[] = [];
  for (const on of repeatDays(day, repeat)) results.push(await schedule(on));
  const { added, busy, error } = repeatResult(results);
  if (added > 0) revalidatePath("/");
  if (error) return { error };
  if (added === 0) return { error: "vehicle_busy" };
  redirect(`/?day=${day}&added=${added}${busy > 0 ? `&busy=${busy}` : ""}`);
}

/**
 * Schedules a day like an earlier one (same routes, buses, drivers, times and fares). Only into
 * today or a later day; departures the day already has are not added twice.
 */
export async function copyDeparturesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const from = daySchema.safeParse(formData.get("from"));
  const to = daySchema.safeParse(formData.get("to"));
  if (!from.success || !to.success || to.data < addisToday() || from.data === to.data) return { error: "form" };
  const [source, existing] = await Promise.all([dal.listBoard(from.data), dal.listBoard(to.data)]);
  const asDay = (d: dal.DepartureDTO) => ({ routeId: d.routeId, vehicleId: d.vehicleId, driverId: d.driverId, time: addisTime(d.departsAt), fare: d.fare, status: d.status });
  // Times already gone today cannot be scheduled; they are left out rather than refused one by one.
  const now = Date.now();
  const plan = planCopy(source.map(asDay), existing.map(asDay), to.data).filter((p) => Date.parse(p.departsAt) > now);
  if (plan.length === 0) return { error: "nothing_to_copy" };
  let failed: string | null = null;
  for (const p of plan) {
    const result = await dal.scheduleDeparture(p);
    if (!result.ok && !failed) failed = result.error;
  }
  revalidatePath("/");
  if (failed) return { error: failed };
  redirect(`/?day=${to.data}`);
}

export async function addRouteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = routeSchema.safeParse(formToObject(formData, ["origin", "destination", "fare"]));
  if (!parsed.success) return { error: "form" };
  const result = await dal.addRoute(parsed.data);
  if (!result.ok) return { error: result.error };
  revalidatePath("/setup");
  return { done: true };
}

export async function addVehicleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = vehicleSchema.safeParse(formToObject(formData, ["plate", "name", "seats"]));
  if (!parsed.success) return { error: "form" };
  const result = await dal.addVehicle(parsed.data);
  if (!result.ok) return { error: result.error };
  revalidatePath("/setup");
  return { done: true };
}

export async function addDriverAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = driverSchema.safeParse(formToObject(formData, ["name", "phone"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  const result = await dal.addDriver(parsed.data);
  if (!result.ok) return { error: result.error };
  revalidatePath("/setup");
  return { done: true };
}

export async function registerParcelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = parcelSchema.safeParse(formToObject(formData, ["route", "senderName", "senderPhone", "receiverName", "receiverPhone", "description", "weight", "fee", "method", "clientRef"]));
  if (!parsed.success) return { error: String(parsed.error.issues[0]?.path[0]).endsWith("Phone") ? "phone" : "form" };
  const result = await dal.registerParcel({ ...parsed.data, weight: parsed.data.weight === "" ? null : parsed.data.weight });
  if (!result.ok) return { error: result.error };
  revalidatePath("/parcels");
  // On to the parcel itself: the photo, the waybill and the label are next.
  return { done: true, next: `/parcels/${result.data}?new=1` };
}

/** An arrived parcel is given out, with the name of the person who took it. */
export async function collectParcelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = collectParcelSchema.safeParse(formToObject(formData, ["parcel", "to"]));
  if (!parsed.success) return { error: "name_required" };
  const result = await dal.collectParcel(parsed.data.parcel, parsed.data.to);
  if (!result.ok) return { error: result.error };
  revalidatePath("/parcels");
  revalidatePath(`/parcels/${parsed.data.parcel}`);
  return { done: true };
}

/** Every parcel still waiting at the office for this route goes on the bus, one after the other. */
export async function loadAllParcelsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const departure = z.uuid().safeParse(formData.get("departure"));
  const parcels = z.array(z.uuid()).min(1).max(200).safeParse(formData.getAll("parcel"));
  if (!departure.success || !parcels.success) return { error: "form" };
  let refused: string | undefined;
  for (const parcel of parcels.data) {
    const result = await dal.setParcelStatus(parcel, "loaded", departure.data);
    if (!result.ok) refused = result.error;
  }
  revalidatePath("/parcels", "layout");
  revalidatePath(`/departures/${departure.data}`);
  // What was refused stays in the list, with the reason under the button.
  return refused ? { error: refused } : { done: true };
}

export async function setParcelStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = parcelStatusSchema.safeParse(formToObject(formData, ["parcel", "status", "departure"]));
  if (!parsed.success) return { error: "form" };
  if (parsed.data.status === "cancelled") {
    const denied = await requireManager();
    if (denied) return denied;
  }
  const result = await dal.setParcelStatus(parsed.data.parcel, parsed.data.status, parsed.data.departure);
  if (!result.ok) return { error: result.error };
  revalidatePath("/parcels");
  revalidatePath(`/parcels/${parsed.data.parcel}`);
  if (parsed.data.departure) revalidatePath(`/departures/${parsed.data.departure}`);
  return { done: true };
}

export async function recordHandoverAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = handoverSchema.safeParse(formToObject(formData, ["day", "kind", "subject", "amount", "note", "clientRef"]));
  if (!parsed.success) return { error: "form" };
  const result = await dal.recordHandover(parsed.data);
  if (!result.ok) return { error: result.error };
  revalidatePath("/cash");
  return { done: true };
}

export async function reverseHandoverAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = reverseHandoverSchema.safeParse(formToObject(formData, ["handover", "day"]));
  if (!parsed.success) return { error: "form" };
  const result = await dal.reverseHandover(parsed.data.handover);
  if (!result.ok) return { error: result.error };
  revalidatePath("/cash");
  return { done: true };
}

export type SetupImportState = { error?: string; added?: number; skipped?: number; failed?: number } | undefined;

/** Adds the routes, buses or drivers of a CSV file, line by line through the same inserts as the Setup forms. */
export async function importSetupAction(_prev: SetupImportState, formData: FormData): Promise<SetupImportState> {
  const denied = await requireManager();
  if (denied) return { error: "errorRole" };
  const kind = formData.get("kind");
  const csv = formData.get("csv");
  if (typeof kind !== "string" || !(IMPORT_KINDS as readonly string[]).includes(kind)) return { error: "errorSave" };
  if (typeof csv !== "string" || csv.trim() === "") return { error: "errorEmpty" };
  if (csv.length > MAX_IMPORT_CHARS) return { error: "errorTooBig" };
  const plan = planSetupImport(kind as ImportKind, csv, await dal.listSetup());
  if (plan.rows.length === 0) return { error: "errorNothing" };
  let added = 0;
  let failed = 0;
  for (const row of plan.rows) {
    const result =
      kind === "routes"
        ? await dal.addRoute(row as RouteRow)
        : kind === "buses"
          ? await dal.addVehicle(row as BusRow)
          : await dal.addDriver(row as DriverRow);
    if (result.ok) added++;
    else if (result.error === "not_allowed") return { error: "errorRole" };
    else failed++;
  }
  if (added === 0) return { error: "errorSave" };
  revalidatePath("/setup");
  return { added, skipped: plan.problems.length, failed };
}
