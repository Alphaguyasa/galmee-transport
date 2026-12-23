"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/transport";
import { getSession, getUserId } from "@/server/dal/session";
import * as dal from "@/server/dal/transport";
import { driverEditSchema, formToObject, routeEditSchema, setupActiveSchema, vehicleEditSchema } from "@/server/validation";

async function requireManager(): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const { profile } = await getSession();
  return profile.role === "staff" ? { error: "not_allowed" } : undefined;
}

/** Names and plates stand on the board, the tickets and the reports. */
function finish(result: dal.Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { done: true };
}

export async function updateRouteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = routeEditSchema.safeParse(formToObject(formData, ["id", "origin", "destination", "fare"]));
  return parsed.success ? finish(await dal.updateRoute(parsed.data)) : { error: "form" };
}

export async function updateVehicleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = vehicleEditSchema.safeParse(formToObject(formData, ["id", "plate", "name", "seats"]));
  return parsed.success ? finish(await dal.updateVehicle(parsed.data)) : { error: "form" };
}

export async function updateDriverAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = driverEditSchema.safeParse(formToObject(formData, ["id", "name", "phone"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  return finish(await dal.updateDriver(parsed.data));
}

export async function setSetupActiveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = setupActiveSchema.safeParse(formToObject(formData, ["id", "kind", "active"]));
  return parsed.success ? finish(await dal.setSetupActive(parsed.data.kind, parsed.data.id, parsed.data.active === "true")) : { error: "form" };
}
