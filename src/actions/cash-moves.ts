"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readMove, type MoveInput, type MoveResult } from "@/lib/galmee/cash-moves";
import { recordCashMove, strikeOutCashMove } from "@/server/dal/cash-moves";
import { getSession } from "@/server/dal/session";

function refresh() {
  revalidatePath("/money-out");
  revalidatePath("/cash");
}

/** Checked again here: a server action is a public endpoint. The database decides who may write down what. */
export async function recordMove(input: MoveInput): Promise<MoveResult> {
  // Here only the office's drawer is kept this way; what a seller pays is a trip cost.
  if ((await getSession()).profile.role === "staff") return { ok: false, problem: "not_allowed" };
  const raw = z.record(z.string(), z.unknown()).safeParse(input);
  const read = raw.success ? readMove({ ...raw.data, amount: String(raw.data.amount ?? "") }) : ({ ok: false, problem: "generic" } as const);
  if (!read.ok) return read;
  const result = await recordCashMove(read.move);
  if (result.ok) refresh();
  return result;
}

export async function strikeOutMove(id: string, reason: string): Promise<MoveResult> {
  await getSession();
  const parsed = z.object({ id: z.uuid(), reason: z.string().trim().min(2).max(200) }).safeParse({ id, reason });
  if (!parsed.success) return { ok: false, problem: "reason" };
  const result = await strikeOutCashMove(parsed.data.id, parsed.data.reason);
  if (result.ok) refresh();
  return result;
}
