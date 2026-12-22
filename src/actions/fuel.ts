"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/transport";
import type { FuelVerdict } from "@/lib/fuel";
import { FUEL_FIELDS } from "@/lib/transport-offline-forms";
import * as dal from "@/server/dal/fuel";
import { getSession, getUserId } from "@/server/dal/session";
import { fixFuelSchema, formToObject, fuelSchema } from "@/server/validation";

export type FuelState = { error?: string; verdict?: FuelVerdict } | undefined;

export async function logFuelAction(_prev: FuelState, formData: FormData): Promise<FuelState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = fuelSchema.safeParse(formToObject(formData, FUEL_FIELDS));
  if (!parsed.success) return { error: "form" };
  const result = await dal.logFuel({ ...parsed.data, odo: parsed.data.odo === "" ? null : parsed.data.odo });
  if (!result.ok) return { error: result.error };
  revalidatePath("/fuel", "layout");
  return { verdict: result.data };
}

/** Owner or manager, on the day the fill was logged; the database checks both again. */
export async function fixFuelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "not_allowed" };
  const parsed = fixFuelSchema.safeParse(formToObject(formData, ["fill", "litres", "cost", "odo", "station", "note"]));
  if (!parsed.success) return { error: "form" };
  const { fill, odo, ...rest } = parsed.data;
  const result = await dal.fixFuel({ id: fill, odo: odo === "" ? null : odo, ...rest });
  if (!result.ok) return { error: result.error };
  revalidatePath("/fuel", "layout");
  return { done: true };
}
