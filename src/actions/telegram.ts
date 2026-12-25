"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseNotifySettings, type NotifySettings } from "@/lib/galmee/notify-settings";
import type { ConfirmResult } from "@/lib/galmee/telegram-confirm";
import {
  createMyTelegramLink,
  decidePendingTelegramChat,
  revokeTelegramLink,
  saveNotifySettings,
  type TelegramLinkResult,
} from "@/server/dal/telegram";

export async function connectMyTelegram(): Promise<TelegramLinkResult> {
  return createMyTelegramLink();
}

export async function disconnectTelegram(id: unknown): Promise<boolean> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return false;
  const ok = await revokeTelegramLink(parsed.data);
  if (ok) revalidatePath("/telegram");
  return ok;
}

export async function saveMessageTimes(input: NotifySettings): Promise<boolean> {
  const parsed = parseNotifySettings(input ?? {});
  if (!parsed) return false;
  const ok = await saveNotifySettings(parsed);
  if (ok) revalidatePath("/telegram");
  return ok;
}

export async function decideTelegramChat(id: unknown, accept: unknown): Promise<ConfirmResult> {
  const parsed = z.object({ id: z.string().uuid(), accept: z.boolean() }).safeParse({ id, accept });
  if (!parsed.success) return { ok: false, reason: "generic" };
  const r = await decidePendingTelegramChat(parsed.data.id, parsed.data.accept);
  revalidatePath("/telegram");
  return r;
}
