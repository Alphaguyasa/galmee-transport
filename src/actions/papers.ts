"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/transport";
import { paperFits } from "@/lib/papers";
import * as dal from "@/server/dal/papers";
import { getSession, getUserId } from "@/server/dal/session";
import type { Result } from "@/server/dal/transport";
import { dropPaperSchema, formToObject, paperSchema, renewPaperSchema } from "@/server/validation";

async function requireManager(): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const { profile } = await getSession();
  return profile.role === "staff" ? { error: "not_allowed" } : undefined;
}

function finish(result: Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/papers");
  revalidatePath("/");
  return { done: true };
}

export async function addPaperAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = paperSchema.safeParse(formToObject(formData, ["holder", "kind", "label", "number", "day"]));
  if (!parsed.success) return { error: "form" };
  const { holder: [holder, holderId], kind, label, number, day } = parsed.data;
  const wrong = paperFits(holder, kind, label);
  return wrong ? { error: wrong } : finish(await dal.addPaper({ holder, holderId, kind, label, number, expiresOn: day }));
}

export async function renewPaperAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = renewPaperSchema.safeParse(formToObject(formData, ["id", "number", "day"]));
  return parsed.success ? finish(await dal.renewPaper({ id: parsed.data.id, number: parsed.data.number, expiresOn: parsed.data.day })) : { error: "form" };
}

export async function dropPaperAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = dropPaperSchema.safeParse(formToObject(formData, ["id"]));
  return parsed.success ? finish(await dal.dropPaper(parsed.data.id)) : { error: "form" };
}
