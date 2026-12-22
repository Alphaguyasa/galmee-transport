import { readOutcome, type CheckOutcome } from "@/lib/ticket-check";

/**
 * Tickets let on from this phone without a network that the server, asked later, did not accept: the same ticket
 * was already used at another door, or it was voided meanwhile. They stay on the phone until someone marks them seen.
 */
export type LateCheck = {
  /** The check's client_ref, so a repeat is listed once. */
  ref: string;
  departure: string;
  code: string;
  /** When this phone let the passenger on. */
  letOnAt: string;
  outcome: Exclude<CheckOutcome, { result: "ok" }>;
};

const KEY = "galmee-transport-late-checks";
const KEEP_MS = 7 * 86_400_000;
const MOST = 30;

/** What the server said about a check that had waited on the phone; null when it agreed (or the entry is not a check). */
export function lateCheck(entry: { rpc: string; client_ref: string; args: Record<string, unknown>; created_at: number }, data: unknown): LateCheck | null {
  if (entry.rpc !== "tr_check_ticket") return null;
  const outcome = readOutcome(data);
  if (outcome.result === "ok") return null;
  return { ref: entry.client_ref, departure: String(entry.args.p_departure ?? ""), code: String(entry.args.p_code ?? ""), letOnAt: new Date(entry.created_at).toISOString(), outcome };
}

/** Newest first, each check once, the oldest dropped when the list is full. */
export function withLateCheck(list: readonly LateCheck[], item: LateCheck): LateCheck[] {
  return [item, ...list.filter((c) => c.ref !== item.ref)].slice(0, MOST);
}

/** The stored list; anything unreadable or older than a week is left out. */
export function parseLateChecks(raw: string | null, now: number = Date.now()): LateCheck[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.flatMap((v): LateCheck[] => {
      const c = (v ?? {}) as Partial<LateCheck>;
      const at = Date.parse(String(c.letOnAt));
      if (typeof c.ref !== "string" || typeof c.departure !== "string" || typeof c.code !== "string" || !c.outcome?.result) return [];
      return Number.isNaN(at) || now - at > KEEP_MS ? [] : [c as LateCheck];
    });
  } catch {
    return [];
  }
}

const NONE: LateCheck[] = [];
let current: LateCheck[] | null = null;
const listeners = new Set<() => void>();

function load(): LateCheck[] {
  try {
    return parseLateChecks(window.localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

function save(next: LateCheck[]) {
  current = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the list still shows until the app is closed.
  }
  listeners.forEach((l) => l());
}

/** The list as an external store, shared by every open tab of the app. */
export const lateChecks = {
  get: (): LateCheck[] => (current ??= load()),
  getServer: (): LateCheck[] => NONE,
  add: (item: LateCheck) => save(withLateCheck(lateChecks.get(), item)),
  seen: (ref: string) => save(lateChecks.get().filter((c) => c.ref !== ref)),
  subscribe(listener: () => void): () => void {
    const fromOtherTab = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      current = null;
      listener();
    };
    listeners.add(listener);
    window.addEventListener("storage", fromOtherTab);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", fromOtherTab);
    };
  },
};
