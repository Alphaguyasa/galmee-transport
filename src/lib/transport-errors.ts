const KNOWN = [
  "route_not_found", "vehicle_not_found", "driver_not_found", "bad_time", "bad_amount", "vehicle_busy",
  "bad_channel", "bad_phone", "departure_not_found", "departure_closed", "bad_seat", "seat_taken",
  "reason_required", "ticket_not_found", "already_voided", "bad_status", "departure_has_tickets",
  "name_required", "description_required", "bad_weight", "parcel_not_found", "wrong_route",
  "bad_kind", "bad_day", "seller_not_found", "handover_not_found", "already_reversed", "not_allowed", "nothing_to_copy",
  "bus_not_found", "odo_backwards", "fuel_not_found", "too_late",
  "seats_free", "standby_full", "no_standby", "standby_not_found", "standby_not_waiting",
  "bus_too_small", "onboard_sold", "ticket_used", "fare_differs", "ticket_moved",
  "bus_hired", "bus_required", "place_required", "price_below_paid", "charter_closed", "charter_has_money", "charter_not_found", "overpayment", "payment_not_found", "bad_note",
  "note_required", "cost_not_found",
  "paper_kind", "paper_name", "paper_exists",
  "out_of_window", "rate_limited",
] as const;

export type TransportErrorKey = (typeof KNOWN)[number] | "route_exists" | "plate_taken" | "driver_exists" | "locked" | "generic";

/** Turns a database error message into a translation key; anything unknown stays generic. */
export function transportErrorKey(message: string | undefined): TransportErrorKey {
  // Read-only: the subscription is not paid ("locked") or the business is held ("paused").
  if (/^(locked|paused)$/.test(message?.trim() ?? "")) return "locked";
  return KNOWN.find((code) => message?.includes(code)) ?? "generic";
}
