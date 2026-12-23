import { costArgs } from "@/lib/transport-offline";
import { costSchema, formToObject, fuelSchema, handoverSchema, parcelSchema } from "@/server/validation";

/** Forms other than the ticket sale whose money RPC may wait on the phone. */
export type OfflineForm = "parcel" | "handover" | "fuel" | "cost";

export const FUEL_FIELDS = ["bus", "day", "litres", "cost", "odo", "station", "note", "clientRef"] as const;

export const COST_FIELDS = ["day", "kind", "amount", "paidFrom", "vehicle", "departure", "note", "clientRef"] as const;

/** What is wrong with a cost, in the words of the form. */
export const costError = (field: unknown) => (field === "note" ? "note_required" : field === "amount" ? "bad_amount" : "form");

export type OfflineCall = { rpc: "tr_register_parcel" | "tr_record_handover" | "tr_log_fuel" | "tr_add_cost"; args: Record<string, unknown> } | { error: string };

/**
 * Validates a form the same way its server action does and builds the RPC call the server
 * action would make, so a queued entry replays exactly what would have been sent online.
 */
export function offlineCall(form: OfflineForm, formData: FormData): OfflineCall {
  if (form === "parcel") {
    const parsed = parcelSchema.safeParse(
      formToObject(formData, ["route", "senderName", "senderPhone", "receiverName", "receiverPhone", "description", "weight", "fee", "method", "clientRef"]),
    );
    if (!parsed.success) return { error: String(parsed.error.issues[0]?.path[0]).endsWith("Phone") ? "phone" : "form" };
    const p = parsed.data;
    return {
      rpc: "tr_register_parcel",
      args: {
        p_route: p.route, p_sender_name: p.senderName, p_sender_phone: p.senderPhone || null,
        p_receiver_name: p.receiverName, p_receiver_phone: p.receiverPhone, p_description: p.description,
        p_weight: p.weight === "" ? null : p.weight, p_fee: p.fee, p_method: p.method, p_client_ref: p.clientRef,
      },
    };
  }
  if (form === "fuel") {
    const parsed = fuelSchema.safeParse(formToObject(formData, FUEL_FIELDS));
    if (!parsed.success) return { error: "form" };
    const f = parsed.data;
    return {
      rpc: "tr_log_fuel",
      args: {
        p_bus: f.bus, p_litres: f.litres, p_cost: f.cost, p_odo: f.odo === "" ? null : f.odo, p_filled_on: f.day,
        p_station: f.station || null, p_note: f.note || null, p_client_ref: f.clientRef,
      },
    };
  }
  if (form === "cost") {
    const parsed = costSchema.safeParse(formToObject(formData, COST_FIELDS));
    return parsed.success ? { rpc: "tr_add_cost", args: costArgs(parsed.data) } : { error: costError(parsed.error.issues[0]?.path[0]) };
  }
  const parsed = handoverSchema.safeParse(formToObject(formData, ["day", "kind", "subject", "amount", "note", "clientRef"]));
  if (!parsed.success) return { error: "form" };
  const h = parsed.data;
  return {
    rpc: "tr_record_handover",
    args: {
      p_day: h.day, p_kind: h.kind, p_amount: h.amount,
      p_seller: h.kind === "seller" ? h.subject : null,
      p_vehicle: h.kind === "vehicle" ? h.subject : null,
      p_note: h.note || null, p_client_ref: h.clientRef,
    },
  };
}
