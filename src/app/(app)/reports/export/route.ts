import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { addDays, addisToday } from "@/lib/day";
import { ethMonthOf, ethMonthRange, formatMonthParam, parseMonthParam, parseWeekEnd, toCsv } from "@/lib/report-month";
import { fuelByBus } from "@/lib/fuel";
import { withQuietBuses } from "@/lib/bus-rows";
import { charterIncome } from "@/lib/charters";
import { costsByBus, costsByRoute, perTrip } from "@/lib/trip-costs";
import { listHiresRange } from "@/server/dal/charters";
import { listCostsRange } from "@/server/dal/costs";
import { listFillsRange } from "@/server/dal/fuel";
import { busReportRange, listSetup, routeReportRange } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

/** CSV of the period report: ?kind=routes|buses and month=YYYY-MM (Ethiopian month) or end=YYYY-MM-DD (7 days). Owners and managers only. */
export async function GET(request: Request) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") === "buses" ? "buses" : "routes";
  const today = addisToday();
  const endParam = url.searchParams.get("end");
  let from: string, to: string, label: string;
  if (endParam) {
    to = parseWeekEnd(endParam, today);
    from = addDays(to, -6);
    label = `${from}-to-${to}`;
  } else {
    const month = parseMonthParam(url.searchParams.get("month") ?? undefined, ethMonthOf(today));
    ({ from, to } = ethMonthRange(month));
    label = formatMonthParam(month);
  }
  const t = await getTranslations("report");

  let rows: (string | number | null)[][];
  if (kind === "buses") {
    const [busRows, fills, costs, hired, tCosts, tCharters, setup] = await Promise.all([
      busReportRange(from, to), listFillsRange(from, to), listCostsRange(from, to), listHiresRange(from, to), getTranslations("costs"), getTranslations("charters"), listSetup(),
    ]);
    // Fuel paid by the crew is in the fuel book already.
    const [spent, hires] = [costsByBus(costs), charterIncome(hired).byBus];
    const fuel = fuelByBus(fills);
    const buses = withQuietBuses(busRows, setup.vehicles, fuel, spent, hires);
    rows = [
      [t("csvPlate"), t("csvBus"), t("departures"), t("csvSeats"), t("csvTickets"), t("csvTicketTotal"), t("csvOnboard"), t("csvFuelLitres"), t("csvFuel"), t("csvPerKm"), tCosts("title"), tCharters("title")],
      ...buses.map((b) => [b.plate, b.name, b.departures, b.seats, b.tickets, b.ticketTotal, b.onboardCash, fuel.get(b.vehicleId)?.litres ?? 0, fuel.get(b.vehicleId)?.cost ?? 0, fuel.get(b.vehicleId)?.birrPerKm ?? null, spent.get(b.vehicleId) ?? 0, hires.get(b.vehicleId) ?? 0]),
    ];
  } else {
    const [routes, costs, tCosts] = await Promise.all([routeReportRange(from, to), listCostsRange(from, to), getTranslations("costs")]);
    const spent = costsByRoute(costs);
    rows = [
      [t("csvFrom"), t("csvTo"), t("departures"), t("csvSeats"), t("csvTickets"), t("csvTicketTotal"), t("csvParcels"), t("csvParcelTotal"), tCosts("title"), t("perTrip")],
      ...routes.map((r) => [r.origin, r.destination, r.departures, r.seats, r.tickets, r.ticketTotal, r.parcels, r.parcelTotal, spent.get(r.routeId) ?? 0, perTrip(r, spent.get(r.routeId) ?? 0)]),
    ];
  }

  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="galmee-transport-${kind}-${label}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
