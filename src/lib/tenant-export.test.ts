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
};

describe("transport tenant export", () => {
  const sheets = tenantExportSheets(data, t, "2026-12-01T10:00:00Z", 50_000);
  const byName = new Map(sheets.map((s) => [s.name, s.rows]));

  it("has an About sheet first and one sheet per record kind, every heading translated", () => {
    expect(sheets.map((s) => s.name)).toEqual(["About", "Routes", "Buses", "Drivers", "Departures", "Tickets", "Parcels", "Cash handovers", "Standby places", "Fuel"]);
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
  });

  it("writes formula-looking text as text in the workbook", () => {
    const xml = new TextDecoder().decode(buildXlsx(sheets));
    expect(xml).toContain("=HYPERLINK(1)");
    expect(xml).not.toContain("<f>");
  });
});
