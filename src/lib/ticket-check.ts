/** Checking tickets at the bus door: codes, the list kept on the phone, and the server's answer. */

export type ManifestSeat = { ticketId: string; seat: number; code: string | null; name: string | null; phoneTail: string | null; checkedAt: string | null };

export type CheckOutcome =
  | { result: "ok"; seat: number; name: string | null; phoneTail: string | null }
  | { result: "already"; seat: number; at: string | null; by: string | null }
  | { result: "wrong_departure"; departure: string }
  | { result: "not_found" }
  /** No network and the code is not in the list on the phone: it may have been sold since. */
  | { result: "not_in_list" };

/** Six characters, none of the look-alikes (0/O, 1/I/L, 5/S, 8/B ...), as the database makes them. */
const CODE = /^[23456789ACDEFHJKMNPRTWXY]{6}$/;

/** A code as typed or scanned: spaces and dashes out, capitals in. Null when it cannot be one of our codes. */
export function cleanCode(raw: string): string | null {
  const v = raw.toUpperCase().replace(/[\s-]/g, "");
  return CODE.test(v) ? v : null;
}

/** "A7K2MP" is easier to read out and to type as "A7K 2MP". */
export const spacedCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** What `tr_check_ticket` answered, read without trusting its shape; anything unknown counts as not found. */
export function readOutcome(data: unknown): CheckOutcome {
  const d = (data ?? {}) as Record<string, unknown>;
  const seat = Number(d.seat) || 0;
  if (d.result === "ok") return { result: "ok", seat, name: text(d.name), phoneTail: text(d.phone_tail) };
  if (d.result === "already") return { result: "already", seat, at: text(d.at), by: text(d.by) };
  if (d.result === "wrong_departure") return { result: "wrong_departure", departure: text(d.departure) ?? "" };
  return { result: "not_found" };
}

/** Checks a code against the list on the phone, for when there is no network. `done` holds codes checked here since it was loaded. */
export function checkOnPhone(list: readonly ManifestSeat[], done: ReadonlyMap<string, string>, code: string): CheckOutcome {
  const seat = list.find((s) => s.code === code);
  if (!seat) return { result: "not_in_list" };
  const at = done.get(code) ?? seat.checkedAt;
  if (at) return { result: "already", seat: seat.seat, at, by: null };
  return { result: "ok", seat: seat.seat, name: seat.name, phoneTail: seat.phoneTail };
}

type EntryLike = { rpc: string; state: string; args: Record<string, unknown> };

/** Codes of this departure checked on this phone and still waiting for the network. */
export function queuedChecks(entries: readonly EntryLike[], departure: string): Set<string> {
  return new Set(
    entries.flatMap((e) =>
      e.rpc === "tr_check_ticket" && e.state === "pending" && e.args.p_departure === departure && typeof e.args.p_code === "string" ? [e.args.p_code] : [],
    ),
  );
}

/** Seats sold but not checked yet, and how many are done. */
export function checkProgress(list: readonly ManifestSeat[], done: { has(code: string): boolean }): { sold: number; checked: number; open: ManifestSeat[] } {
  const open = list.filter((s) => !s.checkedAt && !(s.code && done.has(s.code)));
  return { sold: list.length, checked: list.length - open.length, open };
}

/** The database takes checks from a day before to a day after the departure. */
export function checkWindowOpen(departsAt: string, now: number = Date.now()): boolean {
  return Math.abs(Date.parse(departsAt) - now) <= 86_400_000;
}
