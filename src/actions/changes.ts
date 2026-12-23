"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/transport";
import * as changes from "@/server/dal/changes";
import { getSession, getUserId } from "@/server/dal/session";
import { changeDepartureSchema, formToObject, moveTicketSchema } from "@/server/validation";

export async function changeDepartureAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "not_allowed" };
  const parsed = changeDepartureSchema.safeParse(formToObject(formData, ["departure", "vehicle", "driver", "day", "time", "reason", "tell"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "reason" ? "reason_required" : "form" };
  const { departure, vehicle, driver, day, time, reason, tell } = parsed.data;
  const result = await changes.changeDeparture({ departure, vehicle, driver, departsAt: `${day}T${time}:00+03:00`, reason, tell: tell === "1" });
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  redirect(`/departures/${departure}`);
}

/** The database decides who may: anyone before the bus leaves, owner and manager afterwards. */
export async function moveTicketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = moveTicketSchema.safeParse(formToObject(formData, ["ticket", "to", "seat"]));
  if (!parsed.success) return { error: "form" };
  const result = await changes.moveTicket(parsed.data);
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  redirect(`/departures/${parsed.data.to}/ticket?seat=${parsed.data.seat}`);
}
