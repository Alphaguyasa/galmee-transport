import { describe, expect, it } from "vitest";
import { offlineCall } from "./transport-offline-forms";

const ROUTE = "11111111-1111-4111-8111-111111111111";
const REF = "22222222-2222-4222-8222-222222222222";
const SELLER = "33333333-3333-4333-8333-333333333333";

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

describe("offline calls for parcel and handover forms", () => {
  it("builds the tr_register_parcel call the server action makes", () => {
    const call = offlineCall("parcel", form({
      route: ROUTE, senderName: "Kedir", senderPhone: "", receiverName: "Hana", receiverPhone: "0911 234 567",
      description: "Two sacks", weight: "", fee: "150", method: "cash", clientRef: REF,
    }));
    expect(call).toEqual({
      rpc: "tr_register_parcel",
      args: {
        p_route: ROUTE, p_sender_name: "Kedir", p_sender_phone: null, p_receiver_name: "Hana", p_receiver_phone: "0911234567",
        p_description: "Two sacks", p_weight: null, p_fee: 150, p_method: "cash", p_client_ref: REF,
      },
    });
  });

  it("reads the fee and the weight of a parcel as people type them", () => {
    const call = offlineCall("parcel", form({
      route: ROUTE, senderName: "Kedir", senderPhone: "", receiverName: "Hana", receiverPhone: "0911234567",
      description: "Coffee", weight: "12,5", fee: "1,250", method: "cash", clientRef: REF,
    }));
    expect("args" in call && [call.args.p_weight, call.args.p_fee]).toEqual([12.5, 1250]);
  });

  it("refuses a parcel with a bad receiver phone the same way the server does", () => {
    const call = offlineCall("parcel", form({
      route: ROUTE, senderName: "Kedir", receiverName: "Hana", receiverPhone: "12", description: "Box", weight: "", fee: "10", method: "cash",
    }));
    expect(call).toEqual({ error: "phone" });
  });

  it("builds a seller handover with only the seller set", () => {
    const call = offlineCall("handover", form({ day: "2026-12-01", kind: "seller", subject: SELLER, amount: "450", clientRef: REF }));
    expect(call).toEqual({
      rpc: "tr_record_handover",
      args: { p_day: "2026-12-01", p_kind: "seller", p_amount: 450, p_seller: SELLER, p_vehicle: null, p_note: null, p_client_ref: REF },
    });
    expect(offlineCall("handover", form({ day: "2026-12-01", kind: "vehicle", subject: SELLER, amount: "0" }))).toEqual({ error: "form" });
  });

  it("builds the tr_log_fuel call, with empty fields as null", () => {
    expect(offlineCall("fuel", form({ bus: ROUTE, day: "2026-12-22", litres: "60.5", cost: "7200", odo: "", station: "", note: " night ", clientRef: REF }))).toEqual({
      rpc: "tr_log_fuel",
      args: { p_bus: ROUTE, p_litres: 60.5, p_cost: 7200, p_odo: null, p_filled_on: "2026-12-22", p_station: null, p_note: "night", p_client_ref: REF },
    });
    expect(offlineCall("fuel", form({ bus: ROUTE, day: "2026-12-22", litres: "0", cost: "7200", odo: "", station: "", note: "", clientRef: REF }))).toEqual({ error: "form" });
  });
});

describe("trip costs", () => {
  const cost = { day: "2026-12-23", kind: "toll", amount: "1,250.50", paidFrom: "onboard", departure: ROUTE, note: " Gate 2 ", clientRef: REF };
  it("builds the tr_add_cost call, for a trip or for a bus alone", () => {
    const args = { p_day: "2026-12-23", p_kind: "toll", p_amount: 1250.5, p_paid_from: "onboard", p_vehicle: null, p_departure: ROUTE, p_note: "Gate 2", p_client_ref: REF };
    expect(offlineCall("cost", form(cost))).toEqual({ rpc: "tr_add_cost", args });
    expect(offlineCall("cost", form({ ...cost, departure: "", vehicle: SELLER }))).toEqual({ rpc: "tr_add_cost", args: { ...args, p_vehicle: SELLER, p_departure: null } });
  });
  it("needs a bus or a trip, an amount, and words when it is something else", () => {
    expect(offlineCall("cost", form({ ...cost, departure: "" }))).toEqual({ error: "form" });
    expect(offlineCall("cost", form({ ...cost, amount: "0" }))).toEqual({ error: "bad_amount" });
    expect(offlineCall("cost", form({ ...cost, kind: "other", note: " " }))).toEqual({ error: "note_required" });
  });
});
