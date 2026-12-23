"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/transport";
import * as charters from "@/server/dal/charters";
import { getSession, getUserId } from "@/server/dal/session";
import type { Result } from "@/server/dal/transport";
import { charterPaymentSchema, charterSchema, charterStatusSchema, formToObject, takeBackSchema } from "@/server/validation";

/** Hires are the office's business: owner and managers only (the database says the same). */
async function requireManager(): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const { profile } = await getSession();
  return profile.role === "staff" ? { error: "not_allowed" } : undefined;
}

function finish(result: Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/charters", "layout");
  revalidatePath("/");
  return { done: true };
}

export async function saveCharterAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = charterSchema.safeParse(
    formToObject(formData, ["charter", "name", "phone", "pickup", "destination", "startDay", "startTime", "endDay", "endTime", "price", "vehicle", "driver", "note", "clientRef"]),
  );
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  const { startDay, startTime, endDay, endTime, ...rest } = parsed.data;
  const startsAt = `${startDay}T${startTime}:00+03:00`;
  const endsAt = `${endDay}T${endTime}:00+03:00`;
  if (Date.parse(endsAt) <= Date.parse(startsAt)) return { error: "end_before_start" };
  const result = await charters.saveCharter({ ...rest, startsAt, endsAt });
  if (!result.ok) return { error: result.error };
  finish({ ok: true, data: undefined });
  if (rest.charter) return { done: true };
  redirect(`/charters/${result.data}`);
}

export async function setCharterStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = charterStatusSchema.safeParse(formToObject(formData, ["charter", "status", "reason"]));
  if (!parsed.success) return { error: "form" };
  const { charter, status, reason } = parsed.data;
  if (status === "cancelled" && reason.length < 2) return { error: "reason_required" };
  return finish(await charters.setCharterStatus(charter, status, reason));
}

export async function payCharterAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = charterPaymentSchema.safeParse(formToObject(formData, ["charter", "amount", "method", "clientRef"]));
  return parsed.success ? finish(await charters.payCharter(parsed.data)) : { error: "bad_amount" };
}

export async function takeBackCharterPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = takeBackSchema.safeParse(formToObject(formData, ["payment", "reason"]));
  return parsed.success ? finish(await charters.reverseCharterPayment(parsed.data.payment, parsed.data.reason)) : { error: "reason_required" };
}
