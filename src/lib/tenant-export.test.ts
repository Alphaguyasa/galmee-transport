import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import { tenantExportSheets, type TenantExportInput } from "./tenant-export";
import { buildXlsx } from "./xlsx";

const t = (key: string, values?: Record<string, string | number>) => {
  const text = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], en.export);
  if (typeof text !== "string") throw new Error(`missing export.${key}`);
  return text.replace(/\{(\w+)\}/g, (_, k) => String(values?.[k] ?? ""));
};
const table = (rows: Record<string, unknown>[], truncated = false) => ({ rows, truncated });

const data: TenantExportInput = {
  tenantName: "Selam Bus",
  staff: table([{ user_id: "u1", full_name: "Tigist" }]),
  routes: table([{ id: "r1", origin: "Shashamane", destination: "Hawassa", fare: "120.00", active: true, created_at: "2026-11-01" }]),
  vehicles: table([{ id: "v1", plate: "3-A12345", name: "Bus 4", seats: 60, active: true, created_at: "2026-11-01" }]),
  drivers: table([{ id: "dr1", name: "Lemma", phone: "0911000000", active: false, created_at: "2026-11-01" }]),
  departures: table([{ id: "d1", route_id: "r1", vehicle_id: "v1", driver_id: "dr1", departs_at: "2026-12-01T04:30:00Z", fare: 120, seats: 60, status: "boarding" }]),
  tickets: table([{ id: "t1", departure_id: "d1", seat: 7, fare: 120, passenger_name: "=HYPERLINK(1)", passenger_phone: null, method: "cash", channel: "office", sold_by: "u1", sold_at: "2026-12-01T04:00:00Z" }], true),
  parcels: table([]),
  handovers: table([{ id: "h1", day: "2026-12-01", kind: "vehicle", seller_id: null, vehicle_id: "v1", amount: "450.5", expected: 500, received_by: "u1" }]),
  standby: table([{ id: "s1", departure_id: "d1", number: 2, fare: 80, method: "cash", sold_by: "u1", sold_at: "2026-12-01T05:00:00Z", status: "refunded", refund_reason: "No seat" }]),
  fuel: table([{ id: "f1", filled_on: "2026-12-01", bus_id: "v1", litres: "60.5", cost: "7200", odo_km: 182450, created_by: "u1" }]),
  costs: table([]),
  charters: table([{ id: "c1", number: 4, customer_name: "Hirut", customer_phone: "0911", pickup: "Arada", destination: "Hawassa", vehicle_id: "v1", driver_id: "dr1", price: "18000", paid_total: 8000, balance: 10000, status: "confirmed", created_by: "u1" }]),
  charterPayments: table([{ id: "p1", charter_id: "c1", amount: 8000, method: "telebirr", created_by: "u1" }]),
  changes: table([{ id: "l1", kind: "ticket", departure_id: "d1", ticket_id: "t1", was: { seat: 7 }, became: { seat: 8 }, created_by: "u1", created_at: "2026-12-01T05:00:00Z" }]),
  corrections: table([{ id: "k1", ticket_id: "t1", parcel_id: null, was: { phone: "0911" }, became: { phone: "0922" }, created_by: "u1", created_at: "2026-12-01T05:10:00Z" }]),
  papers: table([{ id: "w1", vehicle_id: "v1", kind: "insurance", number: "EIC-9", expires_on: "2027-03-01", active: true, created_by: "u1" }]),
};

describe("transport tenant export", () => {
  const sheets = tenantExportSheets(data, t, "2026-12-01T10:00:00Z", 50_000);
  const byName = new Map(sheets.map((s) => [s.name, s.rows]));

  it("has an About sheet first and one sheet per record kind, every heading translated", () => {
    expect(sheets.map((s) => s.name)).toEqual(["About", "Routes", "Buses", "Drivers", "Departures", "Tickets", "Parcels", "Cash handovers", "Standby places", "Fuel", "Trip costs", "Charters", "Charter payments", "Changes", "Corrections", "Papers"]);
    expect(byName.get("About")).toContainEqual(["Tickets", 1, "Only the first 50000 rows; ask for a full copy"]);
    expect(byName.get("About")).toContainEqual(["Parcels", 0, null]);
  });

  it("looks up route, bus, driver and seller names beside their ids", () => {
    expect(byName.get("Departures")?.[1]).toEqual([
      "d1", "2026-12-01T04:30:00Z", "Shashamane → Hawassa", "r1", "3-A12345 · Bus 4", "v1", "Lemma", 120, 60, "boarding", null, null,
    ]);
    const ticket = byName.get("Tickets")?.[1] ?? [];
    expect(ticket.slice(3, 9)).toEqual(["2026-12-01T04:30:00Z", "Shashamane → Hawassa", 7, 120, "=HYPERLINK(1)", null]);
    expect(ticket[11]).toBe("Tigist");
    expect(byName.get("Cash handovers")?.[1].slice(3, 7)).toEqual([null, "3-A12345 · Bus 4", 450.5, 500]);
    expect(byName.get("Standby places")?.[1].slice(5, 7)).toEqual([2, 80]);
    expect(byName.get("Fuel")?.[1].slice(2, 6)).toEqual(["3-A12345 · Bus 4", 60.5, 7200, 182450]);
    expect(byName.get("Drivers")?.[1][3]).toBe("No");
    expect(byName.get("Charters")?.[1].slice(8, 13)).toEqual(["3-A12345 · Bus 4", "Lemma", 18000, 8000, 10000]);
    expect(byName.get("Charter payments")?.[1].slice(1, 4)).toEqual([4, 8000, "telebirr"]);
    expect(byName.get("Papers")?.[1].slice(1, 8)).toEqual(["3-A12345 · Bus 4", null, "insurance", null, "EIC-9", "2027-03-01", "Yes"]);
    expect(byName.get("Corrections")?.[1]).toEqual(["k1", "2026-12-01T05:10:00Z", "t1", null, '{"phone":"0911"}', '{"phone":"0922"}', "Tigist"]);
    expect(byName.get("Changes")?.[1].slice(5, 7)).toEqual(['{"seat":7}', '{"seat":8}']);
  });

  it("says who cancelled a parcel, under the right heading", () => {
    const parcel = { id: "pc1", waybill_no: 12, route_id: "r1", fee: 90, method: "cash", status: "cancelled", received_by: "u1", cancelled_at: "2026-12-02T06:00:00Z", cancelled_by: "u1", client_ref: "ref-1" };
    const rows = tenantExportSheets({ ...data, parcels: table([parcel]) }, t, "2026-12-02T10:00:00Z", 50_000).find((s) => s.name === "Parcels")?.rows ?? [];
    expect(rows[1]).toHaveLength(rows[0].length);
    expect(rows[1].slice(-3)).toEqual(["2026-12-02T06:00:00Z", "Tigist", "ref-1"]);
    expect(rows[0].slice(-3, -1)).toEqual(["Cancelled at", "Cancelled by"]);
  });

  it("writes formula-looking text as text in the workbook", () => {
    const xml = new TextDecoder().decode(buildXlsx(sheets));
    expect(xml).toContain("=HYPERLINK(1)");
    expect(xml).not.toContain("<f>");
  });
});
