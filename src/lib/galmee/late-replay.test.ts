import { describe, expect, it } from "vitest";
import { createLateReplay } from "./late-replay";
import type { QueueEntry } from "./offline-queue";
import type { RpcResult } from "./offline-sync";

const NOW = Date.parse("2026-12-27T05:10:00Z"); // 08:10 in Addis Ababa
const entry = (rpc: string, created: string): QueueEntry => ({ seq: 1, client_ref: "c1", rpc, args: { p_amount: 5, p_client_ref: "c1" }, state: "pending", attempts: 0, created_at: Date.parse(created) });
const ok: RpcResult = { data: null, error: null, status: 200 };

function setup(answer: RpcResult = ok) {
  const direct: unknown[] = [];
  const late: unknown[] = [];
  const replay = createLateReplay({
    call: async (rpc, args) => (direct.push([rpc, args]), ok),
    late: async (args) => (late.push(args), answer),
    toArgs: (_rpc, { p_client_ref, ...rest }) => ({ ...rest, p_close_ref: p_client_ref }),
    now: () => NOW,
  });
  return { replay, direct, late };
}

describe("createLateReplay", () => {
  it("sends yesterday's money with both times and the app's own arguments", async () => {
    const { replay, direct, late } = setup();
    await replay(entry("record_sale", "2026-12-26T17:05:00Z"));
    expect(direct).toEqual([]);
    expect(late).toEqual([{ p_rpc: "record_sale", p_args: { p_amount: 5, p_close_ref: "c1" }, p_taken_at: "2026-12-26T17:05:00.000Z", p_sent_at: "2026-12-27T05:10:00.000Z" }]);
  });

  it("goes by the day in Addis Ababa, not in Greenwich", async () => {
    const { replay, direct, late } = setup();
    await replay(entry("record_sale", "2026-12-26T21:30:00Z")); // 00:30 today in Addis Ababa
    expect([direct.length, late.length]).toEqual([1, 0]);
    await replay(entry("record_sale", "2026-12-26T20:30:00Z")); // 23:30 yesterday
    expect([direct.length, late.length]).toEqual([1, 1]);
  });

  it("leaves everything that is not money to the ordinary way", async () => {
    const { replay, direct, late } = setup();
    await replay(entry("sc_save_marks", "2026-12-26T10:00:00Z"));
    expect([direct.length, late.length]).toEqual([1, 0]);
  });

  it("falls back only when the server does not know the function", async () => {
    const missing = setup({ data: null, error: { message: "Could not find the function", code: "PGRST202" }, status: 404 });
    expect(await missing.replay(entry("dr_pay", "2026-12-25T10:00:00Z"))).toEqual(ok);
    expect(missing.direct).toHaveLength(1);
    const no: RpcResult = { data: null, error: { message: "overpayment", code: "P0001" }, status: 400 };
    const refused = setup(no);
    expect(await refused.replay(entry("dr_pay", "2026-12-25T10:00:00Z"))).toEqual(no);
    expect(refused.direct).toHaveLength(0);
    const lost: RpcResult = { data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 };
    const down = setup(lost);
    expect(await down.replay(entry("dr_pay", "2026-12-25T10:00:00Z"))).toEqual(lost);
    expect(down.direct).toHaveLength(0);
  });
});
