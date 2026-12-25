/**
 * A page left open overnight still says "today" and means yesterday: its totals, and the day its forms write down. A
 * phone brings the app back the next morning exactly as it was left, so this is an ordinary morning, not an accident.
 * <NewDay> loads such a page anew. Self-contained: other Galmee apps copy src/lib/galmee unchanged.
 */
import { addisDay } from "./eth-calendar";

/** Shorter than this and somebody may still be in the middle of something at midnight. */
export const IDLE_MS = 2 * 60 * 60 * 1000;

/** Nobody touched the page for hours, and it is another day in Addis Ababa than when they last did. */
export function isStale(lastUsed: number, now: number): boolean {
  return now - lastUsed >= IDLE_MS && addisDay(new Date(lastUsed)) !== addisDay(new Date(now));
}

/** A page that was really left is gone long before this, even on a slow network. */
export const LEAVE_MS = 2 * 60 * 1000;

/** The page said "leaving" a moment ago. Still here after that, it was only a text message, a call or a download. */
export function isLeaving(leftAt: number | null, now: number): boolean {
  return leftAt !== null && now - leftAt < LEAVE_MS;
}

type Typed = { isConnected: boolean; value: string };

/** Something typed is still standing in a form. A field that was saved and emptied, or is gone from the page, is not. */
export function hasTyped(fields: Iterable<Typed>): boolean {
  for (const f of fields) if (f.isConnected && f.value.trim() !== "") return true;
  return false;
}
