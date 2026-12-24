import { searchName } from "@/lib/parcel-search";
import { cleanCode } from "@/lib/ticket-check";

/** Finding a ticket at the window for someone who lost it: by its code, a phone (or its last digits), or a name. */

/** Everything the typed text can mean; a ticket matches when any of them does. */
export type TicketSearch = { code: string | null; digits: string | null; name: string | null };

/** The last four digits of a phone are enough to look for. */
const MIN_DIGITS = 4;

/**
 * A code can look like a name ("TAYECH") or like the end of a phone ("234567"), so nothing is guessed: all readings
 * that fit are looked for. A phone is compared without its leading 0 or +251, but four digits
 * are taken as they are: they are the end of one. Null when nothing is left to look for.
 */
export function parseTicketSearch(raw: string): TicketSearch | null {
  const text = raw.normalize("NFC").trim();
  const code = cleanCode(text);
  const letters = /\p{L}/u.test(text);
  const digits = letters ? "" : text.replace(/\D/g, "").replace(/^(251(?=\d{9}$)|0(?=[1-9]\d{4}))/, "");
  const search = { code, digits: digits.length >= MIN_DIGITS ? digits : null, name: letters ? searchName(text) : null };
  return search.code || search.digits || search.name ? search : null;
}

/** The database filter for a search. Its parts hold only letters, digits, spaces, ' and -, so they cannot add a filter of their own. */
export function ticketFilter({ code, digits, name }: TicketSearch): string {
  return [code ? `check_code.eq.${code}` : null, digits ? `passenger_phone.ilike."%${digits}%"` : null, name ? `passenger_name.ilike."%${name}%"` : null]
    .filter(Boolean)
    .join(",");
}

type Found = { departsAt: string; status: string };

/** Trips still to come first, the nearest on top; then those that have left, the latest on top. */
export function splitFound<T extends Found>(tickets: readonly T[]): { ahead: T[]; gone: T[] } {
  const at = (t: T) => Date.parse(t.departsAt);
  const isAhead = (t: T) => t.status === "scheduled" || t.status === "boarding";
  return { ahead: tickets.filter(isAhead).sort((a, b) => at(a) - at(b)), gone: tickets.filter((t) => !isAhead(t)).sort((a, b) => at(b) - at(a)) };
}
