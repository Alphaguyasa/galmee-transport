/** The papers a bus or a driver must carry, and how long each is still good. */

export const PAPER_KINDS = ["insurance", "inspection", "permit", "licence", "other"] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];
/** Reminded from this many days before the last good day. */
export const REMIND_BEFORE = 30;

export type PaperState = "expired" | "soon" | "ok";

/** Days from today to the last good day; below zero once it is over. */
export const daysLeft = (expiresOn: string, today: string) => Math.round((Date.parse(expiresOn) - Date.parse(today)) / 86_400_000);

/** A paper is still good on the day it runs out. */
export function paperState(expiresOn: string, today: string): PaperState {
  const left = daysLeft(expiresOn, today);
  return left < 0 ? "expired" : left <= REMIND_BEFORE ? "soon" : "ok";
}

type Paper = { expiresOn: string; holderActive: boolean };

/** What to renew now: run out or running out, soonest first. A bus or driver no longer used needs none. */
export function toRenew<T extends Paper>(papers: readonly T[], today: string): T[] {
  return papers.filter((p) => p.holderActive && paperState(p.expiresOn, today) !== "ok").sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
}

/** Buses and drivers in use with no paper written down at all: nobody would be reminded about them. */
export function withoutPapers<T extends { id: string; active: boolean }>(holders: readonly T[], papers: readonly { holderId: string }[]): T[] {
  const known = new Set(papers.map((p) => p.holderId));
  return holders.filter((h) => h.active && !known.has(h.id));
}

/** A licence is a driver's; insurance, inspection and permit are a bus's; anything else needs a name of its own. */
export function paperFits(holder: "vehicle" | "driver", kind: PaperKind, label: string): "paper_kind" | "paper_name" | null {
  if (kind === "other") return label.trim().length >= 2 ? null : "paper_name";
  return (kind === "licence") === (holder === "driver") ? null : "paper_kind";
}
