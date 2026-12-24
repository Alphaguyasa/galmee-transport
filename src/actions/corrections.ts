"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/transport";
import * as corrections from "@/server/dal/corrections";
import { getUserId } from "@/server/dal/session";
import type { Result } from "@/server/dal/transport";
import { fixParcelSchema, fixTicketSchema, formToObject } from "@/server/validation";

const wrong = (field: unknown): ActionState => ({ error: String(field).toLowerCase().endsWith("phone") ? "phone" : "form" });
function finish(result: Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { done: true };
}

/** The database decides who may: everybody before the bus leaves, owner and manager afterwards. */
export async function fixTicketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = fixTicketSchema.safeParse(formToObject(formData, ["ticket", "name", "phone"]));
  return parsed.success ? finish(await corrections.fixTicket(parsed.data)) : wrong(parsed.error.issues[0]?.path[0]);
}

/** Everybody while the parcel is at the counter; on the bus or arrived only owner and manager. */
export async function fixParcelAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = fixParcelSchema.safeParse(formToObject(formData, ["parcel", "senderName", "senderPhone", "receiverName", "receiverPhone", "description", "weight"]));
  return parsed.success ? finish(await corrections.fixParcel(parsed.data)) : wrong(parsed.error.issues[0]?.path[0]);
}
