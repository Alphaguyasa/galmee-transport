import type { XlsxCell, XlsxSheet } from "@/lib/xlsx";

type Row = Record<string, unknown>;
type Table = { rows: Row[]; truncated: boolean };

export type TenantExportInput = {
  tenantName: string;
  staff: Table;
  routes: Table;
  vehicles: Table;
  drivers: Table;
  departures: Table;
  tickets: Table;
  parcels: Table;
  handovers: Table;
  standby: Table;
  fuel: Table;
  costs: Table;
  charters: Table;
  charterPayments: Table;
  changes: Table;
  papers: Table;
  cashMoves: Table;
};

/** Translator for keys under `export` (sheet.*, col.*, about.*, yes, no). */
export type ExportT = (key: string, values?: Record<string, string | number>) => string;

const text = (v: unknown): XlsxCell => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): XlsxCell => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const money = (v: unknown): XlsxCell => {
  const n = num(v);
  return typeof n === "number" ? Math.round(n * 100) / 100 : null;
};

const json = (v: unknown): XlsxCell => (v ? JSON.stringify(v) : null);

function index(rows: Row[], key: string): Map<string, Row> {
  return new Map(rows.map((r) => [String(r[key]), r]));
}

/**
 * The owner's full export as workbook sheets: one sheet per kind of record, names looked up
 * so the file reads without the app (route, bus and seller beside their ids), and an "About"
 * sheet first that says when it was made and whether any sheet hit the row cap.
 */
export function tenantExportSheets(data: TenantExportInput, t: ExportT, exportedAt: string, rowCap: number): XlsxSheet[] {
  const yesNo = (v: unknown): XlsxCell => (v === null || v === undefined ? null : v ? t("yes") : t("no"));
  const routes = index(data.routes.rows, "id");
  const vehicles = index(data.vehicles.rows, "id");
  const drivers = index(data.drivers.rows, "id");
  const staff = index(data.staff.rows, "user_id");
  const departures = index(data.departures.rows, "id");
  const charters = index(data.charters.rows, "id");

  const route = (id: unknown): XlsxCell => {
    const r = id ? routes.get(String(id)) : undefined;
    return r ? `${r.origin} → ${r.destination}` : null;
  };
  const bus = (id: unknown): XlsxCell => {
    const v = id ? vehicles.get(String(id)) : undefined;
    return v ? [v.plate, v.name].filter(Boolean).join(" · ") : null;
  };
  const person = (id: unknown): XlsxCell => (id ? text(staff.get(String(id))?.full_name) : null);
  const head = (...keys: string[]) => keys.map((k) => t(`col.${k}`));

  const sheets: { key: string; table: Table; rows: XlsxCell[][] }[] = [
    {
      key: "routes",
      table: data.routes,
      rows: [
        head("id", "origin", "destination", "fare", "active", "created"),
        ...data.routes.rows.map((r) => [text(r.id), text(r.origin), text(r.destination), money(r.fare), yesNo(r.active), text(r.created_at)]),
      ],
    },
    {
      key: "vehicles",
      table: data.vehicles,
      rows: [
        head("id", "plate", "name", "seats", "active", "created"),
        ...data.vehicles.rows.map((r) => [text(r.id), text(r.plate), text(r.name), num(r.seats), yesNo(r.active), text(r.created_at)]),
      ],
    },
    {
      key: "drivers",
      table: data.drivers,
      rows: [
        head("id", "name", "phone", "active", "created"),
        ...data.drivers.rows.map((r) => [text(r.id), text(r.name), text(r.phone), yesNo(r.active), text(r.created_at)]),
      ],
    },
    {
      key: "departures",
      table: data.departures,
      rows: [
        head("id", "departsAt", "route", "routeId", "bus", "busId", "driver", "fare", "seats", "status", "departedAt", "arrivedAt"),
        ...data.departures.rows.map((r) => [
          text(r.id), text(r.departs_at), route(r.route_id), text(r.route_id), bus(r.vehicle_id), text(r.vehicle_id),
          r.driver_id ? text(drivers.get(String(r.driver_id))?.name) : null, money(r.fare), num(r.seats), text(r.status), text(r.departed_at), text(r.arrived_at),
        ]),
      ],
    },
    {
      key: "tickets",
      table: data.tickets,
      rows: [
        head("id", "soldAt", "departureId", "departsAt", "route", "seat", "fare", "passenger", "phone", "method", "channel", "seller", "voidedAt", "voidReason", "checkCode", "checkedAt", "checkedBy", "clientRef"),
        ...data.tickets.rows.map((r) => {
          const d = departures.get(String(r.departure_id));
          return [
            text(r.id), text(r.sold_at), text(r.departure_id), text(d?.departs_at), route(d?.route_id), num(r.seat), money(r.fare),
            text(r.passenger_name), text(r.passenger_phone), text(r.method), text(r.channel), person(r.sold_by), text(r.voided_at), text(r.void_reason), text(r.check_code), text(r.checked_in_at), person(r.checked_by), text(r.client_ref),
          ];
        }),
      ],
    },
    {
      key: "parcels",
      table: data.parcels,
      rows: [
        head("id", "waybill", "soldAt", "route", "departureId", "sender", "senderPhone", "receiver", "receiverPhone", "description", "weight", "fee", "method", "status", "seller", "loadedAt", "arrivedAt", "collectedAt", "collectedTo", "givenBy", "cancelledAt", "clientRef"),
        ...data.parcels.rows.map((r) => [
          text(r.id), text(r.waybill_no), text(r.sold_at), route(r.route_id), text(r.departure_id), text(r.sender_name), text(r.sender_phone),
          text(r.receiver_name), text(r.receiver_phone), text(r.description), num(r.weight_kg), money(r.fee), text(r.method), text(r.status),
          person(r.received_by), text(r.loaded_at), text(r.arrived_at), text(r.collected_at), text(r.collected_to), person(r.collected_by), text(r.cancelled_at), text(r.client_ref),
        ]),
      ],
    },
    {
      key: "handovers",
      table: data.handovers,
      rows: [
        head("id", "day", "kind", "fromSeller", "fromBus", "amount", "expected", "note", "receivedBy", "created", "reversedAt", "clientRef"),
        ...data.handovers.rows.map((r) => [
          text(r.id), text(r.day), text(r.kind), person(r.seller_id), bus(r.vehicle_id), money(r.amount), money(r.expected), text(r.note),
          person(r.received_by), text(r.created_at), text(r.reversed_at), text(r.client_ref),
        ]),
      ],
    },
    {
      key: "standby",
      table: data.standby,
      rows: [
        head("id", "soldAt", "departureId", "departsAt", "route", "place", "fare", "passenger", "phone", "method", "seller", "status", "ticketId", "seatedAt", "refundedAt", "refundedBy", "refundReason", "clientRef"),
        ...data.standby.rows.map((r) => {
          const d = departures.get(String(r.departure_id));
          return [
            text(r.id), text(r.sold_at), text(r.departure_id), text(d?.departs_at), route(d?.route_id), num(r.number), money(r.fare), text(r.passenger_name), text(r.passenger_phone),
            text(r.method), person(r.sold_by), text(r.status), text(r.ticket_id), text(r.seated_at), text(r.refunded_at), person(r.refunded_by), text(r.refund_reason), text(r.client_ref),
          ];
        }),
      ],
    },
    {
      key: "fuel",
      table: data.fuel,
      rows: [
        head("id", "day", "bus", "litres", "amount", "odometer", "station", "note", "writtenBy", "created", "correctedAt", "clientRef"),
        ...data.fuel.rows.map((r) => [
          text(r.id), text(r.filled_on), bus(r.bus_id), num(r.litres), money(r.cost), num(r.odo_km), text(r.station), text(r.note), person(r.created_by), text(r.created_at), text(r.updated_at), text(r.client_ref),
        ]),
      ],
    },
    {
      key: "costs",
      table: data.costs,
      rows: [
        head("id", "day", "kind", "amount", "paidFrom", "bus", "departureId", "note", "writtenBy", "created", "voidedAt", "voidReason", "clientRef"),
        ...data.costs.rows.map((r) => [
          text(r.id), text(r.day), text(r.kind), money(r.amount), text(r.paid_from), bus(r.vehicle_id), text(r.departure_id), text(r.note), person(r.created_by), text(r.created_at), text(r.voided_at), text(r.void_reason), text(r.client_ref),
        ]),
      ],
    },
    {
      key: "charters",
      table: data.charters,
      rows: [
        head("id", "number", "name", "phone", "origin", "destination", "startsAt", "endsAt", "bus", "driver", "price", "paid", "balance", "status", "note", "cancelReason", "writtenBy", "created", "clientRef"),
        ...data.charters.rows.map((r) => [
          text(r.id), num(r.number), text(r.customer_name), text(r.customer_phone), text(r.pickup), text(r.destination), text(r.starts_at), text(r.ends_at), bus(r.vehicle_id),
          r.driver_id ? text(drivers.get(String(r.driver_id))?.name) : null, money(r.price), money(r.paid_total), money(r.balance), text(r.status), text(r.note), text(r.cancel_reason),
          person(r.created_by), text(r.created_at), text(r.client_ref),
        ]),
      ],
    },
    {
      key: "charterPayments",
      table: data.charterPayments,
      rows: [
        head("id", "charter", "amount", "method", "takesBack", "note", "writtenBy", "created", "clientRef"),
        ...data.charterPayments.rows.map((r) => [
          text(r.id), num(charters.get(String(r.charter_id))?.number), money(r.amount), text(r.method), text(r.reverses_id), text(r.reason), person(r.created_by), text(r.created_at), text(r.client_ref),
        ]),
      ],
    },
    {
      key: "changes",
      table: data.changes,
      rows: [
        head("id", "created", "kind", "departureId", "ticketId", "before", "after", "note", "writtenBy"),
        ...data.changes.rows.map((r) => [text(r.id), text(r.created_at), text(r.kind), text(r.departure_id), text(r.ticket_id), json(r.was), json(r.became), text(r.reason), person(r.created_by)]),
      ],
    },
    {
      key: "papers",
      table: data.papers,
      rows: [
        head("id", "bus", "driver", "kind", "name", "number", "goodUntil", "active", "writtenBy", "created", "correctedAt"),
        ...data.papers.rows.map((r) => [
          text(r.id), bus(r.vehicle_id), r.driver_id ? text(drivers.get(String(r.driver_id))?.name) : null, text(r.kind), text(r.label), text(r.number), text(r.expires_on), yesNo(r.active),
          person(r.created_by), text(r.created_at), text(r.updated_at),
        ]),
      ],
    },
    {
      key: "cashMoves",
      table: data.cashMoves,
      rows: [
        head("id", "day", "kind", "category", "amount", "method", "note", "writtenBy", "created", "voidedAt", "voidReason", "clientRef"),
        ...data.cashMoves.rows.map((r) => [
          text(r.id), text(r.business_date), text(r.kind), text(r.category), money(r.amount), text(r.method), text(r.note), text(r.created_by_name) ?? person(r.created_by), text(r.created_at), text(r.voided_at), text(r.void_reason), text(r.client_ref),
        ]),
      ],
    },
  ];

  const about: XlsxCell[][] = [
    [t("about.field"), t("about.value")],
    [t("about.business"), data.tenantName],
    [t("about.exportedAt"), exportedAt],
    [t("about.dates"), t("about.datesNote")],
    [],
    [t("about.sheet"), t("about.rows")],
    ...sheets.map((s) => [t(`sheet.${s.key}`), s.rows.length - 1, s.table.truncated ? t("about.truncated", { cap: rowCap }) : null]),
  ];

  return [{ name: t("sheet.about"), rows: about }, ...sheets.map((s) => ({ name: t(`sheet.${s.key}`), rows: s.rows }))];
}
