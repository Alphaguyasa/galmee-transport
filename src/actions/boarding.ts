"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/transport";
import type { CheckOutcome } from "@/lib/ticket-check";
import * as standby from "@/server/dal/standby";
import * as check from "@/server/dal/ticket-check";
import { getUserId } from "@/server/dal/session";
import { checkSchema, formToObject, refundStandbySchema, seatStandbySchema, standbySchema } from "@/server/validation";

async function requireLogin() {
  if (!(await getUserId())) redirect("/login");
}

function refresh(departure: string) {
  revalidatePath("/");
  revalidatePath("/cash");
  revalidatePath(`/departures/${departure}`);
}

/** A numbered place in the line of a full departure. */
export async function sellStandbyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = standbySchema.safeParse(formToObject(formData, ["departure", "phone", "name", "method", "clientRef"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  const result = await standby.sellStandby(parsed.data);
  if (!result.ok) {
    // A seat came free in the meantime: the page must show it.
    if (result.error === "seats_free") refresh(parsed.data.departure);
    return { error: result.error };
  }
  refresh(parsed.data.departure);
  redirect(`/departures/${parsed.data.departure}?place=${result.data}`);
}

export async function seatStandbyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = seatStandbySchema.safeParse(formToObject(formData, ["departure", "seat"]));
  if (!parsed.success) return { error: "form" };
  const result = await standby.seatNextStandby(parsed.data.departure, parsed.data.seat);
  if (!result.ok) return { error: result.error };
  refresh(parsed.data.departure);
  redirect(`/departures/${parsed.data.departure}?sold=${parsed.data.seat}`);
}

export async function refundStandbyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = refundStandbySchema.safeParse(formToObject(formData, ["departure", "standby", "reason"]));
  if (!parsed.success) return { error: "reason_required" };
  const result = await standby.refundStandby(parsed.data.standby, parsed.data.reason);
  if (!result.ok) return { error: result.error };
  refresh(parsed.data.departure);
  return { done: true };
}

export type CheckAnswer = { error: string } | { outcome: CheckOutcome };

/** One code at the door. The screen keeps its own count, so nothing is revalidated on every passenger. */
export async function checkTicketAction(input: { departure: string; code: string; clientRef: string }): Promise<CheckAnswer> {
  await requireLogin();
  const parsed = checkSchema.safeParse(input);
  if (!parsed.success) return { error: "form" };
  const result = await check.checkTicket(parsed.data);
  return result.ok ? { outcome: result.data } : { error: result.error };
}
