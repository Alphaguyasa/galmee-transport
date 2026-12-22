import { addDays } from "@/lib/day";

/** The same departure can be put on this many days after the first one in one go. */
export const MAX_REPEAT_DAYS = 14;
export const REPEAT_CHOICES = [0, 1, 2, 3, 6, 13] as const;

/** The first day and the `repeat` days after it. */
export function repeatDays(day: string, repeat: number): string[] {
  return Array.from({ length: Math.min(Math.max(0, Math.trunc(repeat)), MAX_REPEAT_DAYS) + 1 }, (_, i) => addDays(day, i));
}

/** What scheduling several days came to: how many were added, and how many days the bus already had a departure at that time. */
export type RepeatResult = { added: number; busy: number; error: string | null };

/** `error` is the first refusal that was not "this bus already leaves then", which on a repeat simply means the day has it. */
export function repeatResult(results: readonly ({ ok: true } | { ok: false; error: string })[]): RepeatResult {
  const refused = results.flatMap((r) => (r.ok ? [] : [r.error]));
  return { added: results.length - refused.length, busy: refused.filter((e) => e === "vehicle_busy").length, error: refused.find((e) => e !== "vehicle_busy") ?? null };
}
