import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { SaleLine } from "@/lib/day-sales";
import { readPages } from "@/lib/read-pages";
import type { SoldLine } from "@/lib/seller-totals";

export type DaySaleDTO = SaleLine & {
  seller: string;
  /** Seat, waybill or standby number. */
  no: number;
  who: string | null;
  phone: string | null;
  route: string;
  departsAt: string | null;
  href: string;
};

const CAP = 20_000;
type RouteOf = { origin: string; destination: string } | null;
type TripOf = { departs_at: string; tr_routes: RouteOf } | null;
const routeName = (r: RouteOf | undefined) => (r ? `${r.origin} → ${r.destination}` : "");

/**
 * Tickets, parcels and waiting standby places sold on a day (voided and cancelled ones left out), newest first: the same
 * rows the evening count adds up. `seller` narrows it to one person.
 */
export async function listDaySales(day: string, seller?: string): Promise<DaySaleDTO[]> {
  const supabase = await createClient();
  const [tickets, parcels, standby] = await Promise.all([
    readPages((a, b) => {
      const q = supabase
        .from("tr_tickets")
        .select("id, departure_id, seat, fare, method, channel, sold_by, sold_at, passenger_name, passenger_phone, tr_departures(departs_at, tr_routes(origin, destination))")
        .eq("sold_day", day)
        .is("voided_at", null);
      return (seller ? q.eq("sold_by", seller) : q).order("id").range(a, b);
    }, CAP),
    readPages((a, b) => {
      const q = supabase
        .from("tr_parcels")
        .select("id, waybill_no, fee, method, received_by, sold_at, sender_name, sender_phone, tr_routes(origin, destination)")
        .eq("sold_day", day)
        .neq("status", "cancelled");
      return (seller ? q.eq("received_by", seller) : q).order("id").range(a, b);
    }, CAP),
    readPages((a, b) => {
      const q = supabase
        .from("tr_standby")
        .select("id, departure_id, number, fare, method, sold_by, sold_at, passenger_name, passenger_phone, tr_departures(departs_at, tr_routes(origin, destination))")
        .eq("sold_day", day)
        .eq("status", "waiting");
      return (seller ? q.eq("sold_by", seller) : q).order("id").range(a, b);
    }, CAP),
  ]);
  const { data: people } = await supabase.from("profiles").select("user_id, full_name");
  const names = new Map((people ?? []).map((p) => [p.user_id, p.full_name]));
  const lines: DaySaleDTO[] = [
    ...tickets.rows.map((r): DaySaleDTO => {
      const trip = r.tr_departures as TripOf;
      return {
        id: r.id, kind: "ticket", at: r.sold_at, sellerId: r.sold_by, seller: names.get(r.sold_by) ?? "", amount: Number(r.fare), method: r.method, onboard: r.channel === "onboard",
        no: r.seat, who: r.passenger_name, phone: r.passenger_phone, route: routeName(trip?.tr_routes), departsAt: trip?.departs_at ?? null, href: `/departures/${r.departure_id}/ticket?seat=${r.seat}`,
      };
    }),
    ...parcels.rows.map((r): DaySaleDTO => ({
      id: r.id, kind: "parcel", at: r.sold_at, sellerId: r.received_by, seller: names.get(r.received_by) ?? "", amount: Number(r.fee), method: r.method, onboard: false,
      no: r.waybill_no, who: r.sender_name, phone: r.sender_phone, route: routeName(r.tr_routes as RouteOf), departsAt: null, href: `/parcels/${r.id}`,
    })),
    ...standby.rows.map((r): DaySaleDTO => {
      const trip = r.tr_departures as TripOf;
      return {
        id: r.id, kind: "standby", at: r.sold_at, sellerId: r.sold_by, seller: names.get(r.sold_by) ?? "", amount: Number(r.fare), method: r.method, onboard: false,
        no: r.number, who: r.passenger_name, phone: r.passenger_phone, route: routeName(trip?.tr_routes), departsAt: trip?.departs_at ?? null, href: `/departures/${r.departure_id}/standby?place=${r.number}`,
      };
    }),
  ];
  return lines.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
}

/** Tickets and parcels sold between two days (inclusive; voided and cancelled ones left out) with who sold them, and everybody's name. */
export async function listSoldRange(from: string, to: string): Promise<{ lines: SoldLine[]; names: Map<string, string> }> {
  const supabase = await createClient();
  const cap = 200_000;
  const [tickets, parcels, people] = await Promise.all([
    readPages((a, b) => supabase.from("tr_tickets").select("sold_by, fare, method").gte("sold_day", from).lte("sold_day", to).is("voided_at", null).order("id").range(a, b), cap),
    readPages((a, b) => supabase.from("tr_parcels").select("received_by, fee, method").gte("sold_day", from).lte("sold_day", to).neq("status", "cancelled").order("id").range(a, b), cap),
    supabase.from("profiles").select("user_id, full_name"),
  ]);
  return {
    lines: [
      ...tickets.rows.map((r): SoldLine => ({ sellerId: r.sold_by, kind: "ticket", amount: Number(r.fare), method: r.method })),
      ...parcels.rows.map((r): SoldLine => ({ sellerId: r.received_by, kind: "parcel", amount: Number(r.fee), method: r.method })),
    ],
    names: new Map((people.data ?? []).map((p) => [p.user_id, p.full_name])),
  };
}
