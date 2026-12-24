/** Finding a parcel at the counter: by its waybill number (typed or scanned), a phone, or a name. */

export type ParcelSearch = { by: "waybill"; no: number } | { by: "phone"; digits: string } | { by: "name"; name: string } | null;

/** What the QR on a waybill and on the parcel's label holds. */
export const waybillCode = (no: number) => `WB-${no}`;

/** The waybill number in a scanned code, or null when it is not one of ours (a ticket, a payment code, a website). */
export function readWaybillCode(raw: string): number | null {
  const m = /^WB-(\d{1,8})$/i.exec(raw.trim());
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

/**
 * A typed name with only what may reach the database filter; the rest would be filter syntax or wildcards. Afaan Oromo
 * names carry a '. Null when fewer than two letters are left.
 */
export function searchName(text: string): string | null {
  const name = text.normalize("NFC").replace(/[^\p{L}\p{M}\p{N} '’-]/gu, " ").replace(/\s+/g, " ").trim();
  return name.replace(/[^\p{L}]/gu, "").length >= 2 ? name : null;
}

/**
 * Reads what was typed. Up to six digits are a waybill number; a longer number is a phone, compared without its
 * leading 0 or +251 so 0911..., 911... and +251911... all find the same person. Anything with letters is a name.
 * Null when nothing is left to look for.
 */
export function parseParcelSearch(raw: string): ParcelSearch {
  const text = raw.normalize("NFC").trim();
  const scanned = readWaybillCode(text);
  if (scanned !== null) return { by: "waybill", no: scanned };
  if (/\p{L}/u.test(text)) {
    const name = searchName(text);
    return name ? { by: "name", name } : null;
  }
  const digits = text.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length < 7) return Number(digits) > 0 ? { by: "waybill", no: Number(digits) } : null;
  return { by: "phone", digits: digits.replace(/^(251|0)/, "") };
}
