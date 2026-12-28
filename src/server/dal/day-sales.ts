import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { SaleLine } from "@/lib/day-sales";
import { asSale, lateReturnHref, lateSalesOf } from "@/lib/late-returns";
import { readPages } from "@/lib/read-pages";
import type { SoldLine } from "@/lib/seller-totals";
import { listLateReturns } from "@/server/dal/late-returns";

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
 * Tickets, parcels and waiting standby places sold on a day, newest first: the same rows the evening count adds up. What
 * was given back on the same day is left out; given back later, it still counts on its day. `seller` narrows it to one person.
 */
export async function listDaySales(day: string, seller?: string): Promise<DaySaleDTO[]> {
  const supabase = await createClient();
  const [tickets, parcels, standby, late] = await Promise.all([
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
    listLateReturns(day),
  ]);
  // read-ok: only the names beside the figures; a line without one stays right.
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
    ...lateSalesOf(late, day, seller).map((r): DaySaleDTO => ({
      ...asSale(r), seller: names.get(r.soldBy) ?? "", no: r.no, who: r.who, phone: r.phone, route: r.route, departsAt: r.departsAt, href: lateReturnHref(r),
    })),
  ];
  return lines.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
}

/** Payments for hired buses recorded on a day, without those taken back since. Owner and manager only (RLS). */
export async function listCharterPayments(day: string): Promise<DaySaleDTO[]> {
  const supabase = await createClient();
  const from = Date.parse(`${day}T00:00:00+03:00`);
  const { data, error } = await supabase
    .from("tr_charter_payments")
    .select("id, charter_id, amount, method, created_by, created_at, tr_charters(number, customer_name, customer_phone, pickup, destination)")
    .is("reverses_id", null)
    .gte("created_at", new Date(from).toISOString())
    .lt("created_at", new Date(from + 86_400_000).toISOString())
    .order("created_at")
    .limit(500);
  if (error) throw new Error("read_failed");
  if (data.length === 0) return [];
  const [back, people] = await Promise.all([
    supabase.from("tr_charter_payments").select("reverses_id").in("reverses_id", data.map((r) => r.id)),
    supabase.from("profiles").select("user_id, full_name"),
  ]);
  if (back.error) throw new Error("read_failed");
  const gone = new Set(back.data.map((r) => r.reverses_id));
  // read-ok: only the names beside the figures; a line without one stays right.
  const names = new Map((people.data ?? []).map((p) => [p.user_id, p.full_name]));
  return data
    .filter((r) => !gone.has(r.id))
    .map((r): DaySaleDTO => ({
      id: r.id, kind: "charter", at: r.created_at, sellerId: r.created_by ?? "", seller: names.get(r.created_by ?? "") ?? "", amount: Number(r.amount), method: r.method, onboard: false,
      no: r.tr_charters?.number ?? 0, who: r.tr_charters?.customer_name ?? null, phone: r.tr_charters?.customer_phone ?? null,
      route: r.tr_charters ? `${r.tr_charters.pickup} → ${r.tr_charters.destination}` : "", departsAt: null, href: `/charters/${r.charter_id}`,
    }));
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
    // read-ok: only the names beside the figures; a line without one stays right.
    names: new Map((people.data ?? []).map((p) => [p.user_id, p.full_name])),
  };
}
