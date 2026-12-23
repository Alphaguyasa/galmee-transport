"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/transport";
import { COST_FIELDS, costError } from "@/lib/transport-offline-forms";
import * as costs from "@/server/dal/costs";
import { getSession, getUserId } from "@/server/dal/session";
import type { Result } from "@/server/dal/transport";
import { costSchema, formToObject, strikeOutCostSchema } from "@/server/validation";

function finish(result: Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/cash");
  revalidatePath("/departures/[id]", "layout");
  return { done: true };
}

/** Whoever sells may write a cost down; the database allows staff today and yesterday only. */
export async function addCostAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = costSchema.safeParse(formToObject(formData, COST_FIELDS));
  if (!parsed.success) return { error: costError(parsed.error.issues[0]?.path[0]) };
  return finish(await costs.addCost(parsed.data));
}

/** Striking out raises what somebody must hand over: owner and managers only (the database says the same). */
export async function strikeOutCostAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "not_allowed" };
  const parsed = strikeOutCostSchema.safeParse(formToObject(formData, ["cost", "reason"]));
  return parsed.success ? finish(await costs.strikeOutCost(parsed.data.cost, parsed.data.reason)) : { error: "reason_required" };
}
