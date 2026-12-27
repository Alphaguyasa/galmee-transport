import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { NotQueueableError } from "@/lib/galmee/offline-queue";
import { createTransportQueue, isNetworkFailure, queuedSeats, ticketArgs } from "./transport-offline";

describe("transport offline queue", () => {
  it("queues a ticket sale once per client_ref and refuses calls that are not money RPCs", async () => {
    let i = 0;
    const q = createTransportQueue({ newRef: () => `ref-${++i}` });
    const args = { p_departure: "d1", p_seat: 5, p_method: "cash", p_channel: "office" };
    expect(await q.enqueue("tr_sell_ticket", args)).toEqual({ client_ref: "ref-1", queued: true });
    expect((await q.enqueue("tr_sell_ticket", { ...args, p_client_ref: "ref-1" })).queued).toBe(false);
    expect((await q.list()).map((e) => e.args.p_client_ref)).toEqual(["ref-1"]);
    await expect(q.enqueue("tr_void_ticket", { p_ticket: "t1" })).rejects.toBeInstanceOf(NotQueueableError);
    await expect(q.enqueue("tr_route_report", { p_day: "2026-11-22" })).rejects.toBeInstanceOf(NotQueueableError);
    q.close();
  });
});

describe("ticket sale helpers", () => {
  const sale = { departure: "d1", seat: 7, phone: "", name: "Abebe", method: "cash", channel: "office", clientRef: "r1" };

  it("builds the same tr_sell_ticket arguments as the server path, empty fields as null", () => {
    expect(ticketArgs(sale)).toEqual({
      p_departure: "d1", p_seat: 7, p_phone: null, p_name: "Abebe", p_method: "cash", p_channel: "office", p_client_ref: "r1",
    });
  });

  it("lists only waiting ticket sales of the given departure", () => {
    const entries = [
      { rpc: "tr_sell_ticket", state: "pending", args: { p_departure: "d1", p_seat: 3 } },
      { rpc: "tr_sell_ticket", state: "dead", args: { p_departure: "d1", p_seat: 4 } },
      { rpc: "tr_sell_ticket", state: "pending", args: { p_departure: "d2", p_seat: 5 } },
      { rpc: "tr_register_parcel", state: "pending", args: { p_departure: "d1", p_seat: 6 } },
      { rpc: "tr_sell_ticket", state: "pending", args: { p_departure: "d1", p_seat: "9" } },
    ];
    expect([...queuedSeats(entries, "d1")].sort()).toEqual([3, 9]);
  });

  it("treats only a failed fetch as a network failure", () => {
    expect(isNetworkFailure(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkFailure(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/x" }))).toBe(false);
    expect(isNetworkFailure(new Error("seat_taken"))).toBe(false);
    expect(isNetworkFailure(new Error("An unexpected response was received from the server."))).toBe(true);
    expect(isNetworkFailure(Object.assign(new Error("Server Action was not found"), { name: "UnrecognizedActionError" }))).toBe(true);
  });
});
