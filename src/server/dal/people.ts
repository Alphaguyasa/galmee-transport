import "server-only";
import { createClient } from "@/lib/supabase/server";
import { latestName, phoneForms } from "@/lib/known-person";

/** The name last given with a phone, on a ticket or a parcel of this company. Null when nobody is known by it, or it could not be read. */
export async function knownName(phone: string): Promise<string | null> {
  const forms = phoneForms(phone);
  if (!forms) return null;
  const supabase = await createClient();
  const [ticket, sent, received] = await Promise.all([
    supabase.from("tr_tickets").select("passenger_name, sold_at").in("passenger_phone", forms).not("passenger_name", "is", null).order("sold_at", { ascending: false }).limit(1),
    supabase.from("tr_parcels").select("sender_name, sold_at").in("sender_phone", forms).order("sold_at", { ascending: false }).limit(1),
    supabase.from("tr_parcels").select("receiver_name, sold_at").in("receiver_phone", forms).order("sold_at", { ascending: false }).limit(1),
  ]);
  return latestName([
    // read-ok: a help while typing.
    ...(ticket.data ?? []).map((r) => ({ name: r.passenger_name, at: r.sold_at })),
    // read-ok: a help while typing.
    ...(sent.data ?? []).map((r) => ({ name: r.sender_name, at: r.sold_at })),
    // read-ok: a help while typing.
    ...(received.data ?? []).map((r) => ({ name: r.receiver_name, at: r.sold_at })),
  ]);
}
