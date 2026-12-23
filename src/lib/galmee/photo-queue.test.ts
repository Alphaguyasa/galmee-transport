import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPhotoQueue, fitJpeg, photoPath, photoSender, photoStrings, PhotoQueueFullError, shouldRetry, type PhotoClient, type PhotoJob, type PhotoQueue, type SendResult } from "./photo-queue";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const jpeg = (n = 10) => new Blob([new Uint8Array(n)], { type: "image/jpeg" });

describe("fitJpeg", () => {
  it("brings a 4 MB phone photo under 300 KB at 1600 px or less", async () => {
    // About 0.4 bytes per pixel at full quality, like a busy photo.
    const encode = vi.fn(async (s: { width: number; height: number }, q: number) => new Blob([new Uint8Array(Math.round(s.width * s.height * 0.4 * q))], { type: "image/jpeg" }));
    const r = await fitJpeg({ width: 4000, height: 3000 }, encode);
    expect(r.ok && r.blob.size <= 300 * 1024).toBe(true);
    expect(encode.mock.calls[0][0]).toEqual({ width: 1600, height: 1200 });
  });
  it("never enlarges a small picture", async () => {
    const encode = vi.fn(async () => jpeg());
    await fitJpeg({ width: 640, height: 480 }, encode);
    expect(encode).toHaveBeenCalledWith({ width: 640, height: 480 }, 0.82);
  });
  it("gives a reason when it cannot", async () => {
    expect(await fitJpeg({ width: 0, height: 10 }, async () => jpeg())).toEqual({ ok: false, reason: "not_an_image" });
    expect(await fitJpeg({ width: 10, height: 10 }, async () => null)).toEqual({ ok: false, reason: "not_an_image" });
    expect(await fitJpeg({ width: 10, height: 10 }, async () => jpeg(50), { maxBytes: 20 })).toEqual({ ok: false, reason: "too_large" });
  });
});

describe("photoPath", () => {
  it("builds the path the bucket accepts and refuses anything else", () => {
    expect(photoPath(A.toUpperCase(), B, C)).toBe(`${A}/${B}/${C}.jpg`);
    for (const bad of ["", "..", `${B}/x`]) expect(() => photoPath(A, bad, C)).toThrow("bad_photo_path");
  });
});

let n = 0;
let q: PhotoQueue;
let clock = 0;
afterEach(async () => q?.close());
function make(send: (job: PhotoJob) => Promise<SendResult>, extra: { online?: () => boolean; maxWaiting?: number } = {}) {
  q = createPhotoQueue({ dbName: `photos-${++n}`, send, isOnline: extra.online, maxWaiting: extra.maxWaiting, now: () => ++clock });
  return q;
}
const add = (id: string, record = A) => q.add({ id, record, path: `p/${id}.jpg`, meta: { stage: "before" }, blob: jpeg(3) });

describe("photo queue", () => {
  it("keeps a photo taken offline and sends it once when the network is back", async () => {
    let online = false;
    const send = vi.fn(async () => ({ ok: true }) as const);
    make(send, { online: () => online });
    await add("one");
    expect(await q.sendAll()).toEqual({ sent: [] });
    expect(send).not.toHaveBeenCalled();
    const [kept] = await q.list(A);
    expect(kept).toMatchObject({ id: "one", record: A, meta: { stage: "before" }, state: "pending" });
    expect([kept.blob.size, kept.blob.type]).toEqual([3, "image/jpeg"]);
    online = true;
    // Reconnect fires several triggers at once.
    await Promise.all([q.sendAll(), q.sendAll(), q.sendAll()]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await q.count()).toBe(0);
  });

  it("stops at a network failure and keeps the order", async () => {
    const seen: string[] = [];
    let fail = true;
    make(async (job) => {
      seen.push(job.id);
      if (fail) throw new TypeError("Failed to fetch");
      return { ok: true };
    });
    await add("one");
    await add("two");
    await q.sendAll();
    expect(seen).toEqual(["one"]);
    expect((await q.list()).map((p) => [p.id, p.state, p.attempts])).toEqual([["one", "pending", 1], ["two", "pending", 0]]);
    fail = false;
    expect(await q.sendAll()).toEqual({ sent: ["one", "two"] });
  });

  it("sets a refused photo aside with the reason and goes on with the next", async () => {
    let refuse = true;
    make(async (job) => (job.id === "one" && refuse ? { ok: false, retry: false, message: "job_closed" } : { ok: true }));
    await add("one");
    await add("two");
    expect(await q.sendAll()).toEqual({ sent: ["two"] });
    expect(await q.list()).toMatchObject([{ id: "one", state: "refused", error: "job_closed" }]);
    expect(await q.sendAll()).toEqual({ sent: [] });
    refuse = false;
    await q.retry("one");
    expect(await q.sendAll()).toEqual({ sent: ["one"] });
  });

  it("sends a photo added while another is on its way", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    make(async (job) => {
      if (job.id === "one") await gate;
      return { ok: true };
    });
    await add("one");
    const first = q.sendAll();
    await add("two");
    const second = q.sendAll();
    release();
    await Promise.all([first, second]);
    expect(await q.count()).toBe(0);
  });

  it("does not bring back a photo removed while it was being sent", async () => {
    make(async (job) => {
      await q.remove(job.id);
      return { ok: false, retry: true, message: "timeout" };
    });
    await add("one");
    await q.sendAll();
    expect(await q.count()).toBe(0);
  });

  it("holds only so many, lists by record and tells listeners", async () => {
    make(async () => ({ ok: true }), { maxWaiting: 2 });
    const heard = vi.fn();
    const stop = q.subscribe(heard);
    await add("one", A);
    await add("two", B);
    await expect(add("three")).rejects.toBeInstanceOf(PhotoQueueFullError);
    expect((await q.list(B)).map((p) => p.id)).toEqual(["two"]);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    await q.remove("one");
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe("photoSender", () => {
  const job: PhotoJob = { id: C, record: B, path: photoPath(A, B, C), meta: { stage: "after" }, blob: jpeg(), state: "pending", attempts: 0, created_at: 1 };
  const client = (up: unknown, rpc: unknown) => {
    const upload = vi.fn(async () => ({ error: up }));
    const call = vi.fn(async () => rpc);
    return { upload, call, c: { storage: { from: () => ({ upload }) }, rpc: call } as unknown as PhotoClient };
  };
  const sender = (c: PhotoClient) => photoSender({ client: c, bucket: "b", rpc: "add_photo", args: (j) => ({ p_job: j.record, p_path: j.path, p_stage: j.meta.stage }) });

  it("uploads, then records", async () => {
    const { c, upload, call } = client(null, { error: null, status: 200 });
    expect(await sender(c)(job)).toEqual({ ok: true });
    expect(upload).toHaveBeenCalledWith(job.path, job.blob, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
    expect(call).toHaveBeenCalledWith("add_photo", { p_job: B, p_path: job.path, p_stage: "after" });
  });
  it("goes on to record when the file is already there from an earlier try", async () => {
    const { c, call } = client({ message: "The resource already exists", statusCode: "409" }, { error: null, status: 200 });
    expect(await sender(c)(job)).toEqual({ ok: true });
    expect(call).toHaveBeenCalledTimes(1);
  });
  it("tells a lost line from a refusal", async () => {
    expect(await sender(client({ message: "Failed to fetch" }, null).c)(job)).toMatchObject({ ok: false, retry: true });
    expect(await sender(client({ message: "new row violates row-level security policy", statusCode: "403" }, null).c)(job)).toMatchObject({ ok: false, retry: false });
    expect(await sender(client(null, { error: { message: "too_many_photos", code: "P0001" }, status: 400 }).c)(job)).toEqual({ ok: false, retry: false, message: "too_many_photos" });
    expect(await sender(client(null, { error: { message: "" }, status: 0 }).c)(job)).toMatchObject({ retry: true });
  });
  it("tries again after an expired session or a busy server", () => {
    for (const s of [401, 408, 429, 500, 503]) expect(shouldRetry({ message: "x" }, s)).toBe(true);
    for (const s of [400, 403, 404, 413]) expect(shouldRetry({ message: "x" }, s)).toBe(false);
  });
});

describe("photoStrings", () => {
  it("has every text in the three languages", () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v).map((x) => `${k}.${x}`) : [k])).sort();
    expect(keys(photoStrings("am"))).toEqual(keys(photoStrings("en")));
    expect(keys(photoStrings("om"))).toEqual(keys(photoStrings("en")));
    expect(photoStrings("xx")).toBe(photoStrings("en"));
    expect(photoStrings("en").waiting(1)).toContain("1 photo is");
  });
});
