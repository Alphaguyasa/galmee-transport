/**
 * Photos for a record (a car at the garage door, a parcel at the bus office), taken with or without a network.
 *
 * - `shrinkToJpeg` makes the phone's picture small enough for a slow line: JPEG, 1600 px on the long edge, about 300 KB.
 * - `createPhotoQueue` keeps each photo on the phone (IndexedDB) until the server has it, so a photo taken in a yard
 *   without a signal is never lost, also after a refresh. Oldest first, one at a time.
 * - `photoSender` sends one photo: the file first, then the app's RPC that puts it on the record. Both steps can be
 *   repeated safely: a file that is already there counts as uploaded, and the RPC must answer the same path twice with
 *   the same row.
 *
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged. The component is
 * `src/components/galmee/photo-capture.tsx`.
 */
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { askToKeep } from "./keep-storage";

export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_MAX_BYTES = 300 * 1024;

type Size = { width: number; height: number };
export type JpegEncoder = (size: Size, quality: number) => Promise<Blob | null>;
export type ShrinkOutcome = { ok: true; blob: Blob } | { ok: false; reason: "not_an_image" | "too_large" };

const QUALITIES = [0.82, 0.72, 0.6, 0.48];
const SCALES = [1, 0.8, 0.64, 0.5];

/** Steps quality, then size, down until the picture fits. Never enlarges. */
export async function fitJpeg(original: Size, encode: JpegEncoder, opts: { maxEdge?: number; maxBytes?: number } = {}): Promise<ShrinkOutcome> {
  const { maxEdge = PHOTO_MAX_EDGE, maxBytes = PHOTO_MAX_BYTES } = opts;
  if (!(original.width > 0) || !(original.height > 0)) return { ok: false, reason: "not_an_image" };
  const fit = Math.min(1, maxEdge / Math.max(original.width, original.height));
  for (const s of SCALES) {
    const size = { width: Math.max(1, Math.round(original.width * fit * s)), height: Math.max(1, Math.round(original.height * fit * s)) };
    for (const q of QUALITIES) {
      const blob = await encode(size, q);
      if (!blob || blob.type !== "image/jpeg") return { ok: false, reason: "not_an_image" };
      if (blob.size <= maxBytes) return { ok: true, blob };
    }
  }
  return { ok: false, reason: "too_large" };
}

/** Browser only. Redrawing also turns the picture the right way up and drops the place and phone details a camera writes into it. */
export async function shrinkToJpeg(file: Blob, opts: { maxEdge?: number; maxBytes?: number } = {}): Promise<ShrinkOutcome> {
  if (!file.type.startsWith("image/")) return { ok: false, reason: "not_an_image" };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { ok: false, reason: "not_an_image" };
  }
  const canvas = document.createElement("canvas");
  const encode: JpegEncoder = (size, quality) =>
    new Promise((resolve) => {
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.fillStyle = "#fff"; // a see-through picture would come out black as a JPEG
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.drawImage(bitmap, 0, 0, size.width, size.height);
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality);
    });
  try {
    return await fitJpeg({ width: bitmap.width, height: bitmap.height }, encode, opts);
  } finally {
    bitmap.close();
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** "<tenant>/<record>/<photo>.jpg", the shape the bucket policies accept; throws on anything else. */
export function photoPath(tenantId: string, recordId: string, photoId: string): string {
  const parts = [tenantId, recordId, photoId].map((p) => p.toLowerCase());
  if (!parts.every((p) => UUID.test(p))) throw new Error("bad_photo_path");
  return `${parts.join("/")}.jpg`;
}

export type PhotoJob = {
  /** Also the file name, so a photo keeps its path however often it is sent. */
  id: string;
  /** The record it belongs to, e.g. the job card. */
  record: string;
  path: string;
  /** What the app's RPC needs besides the path, e.g. `{ stage: "before", note: "…" }`. */
  meta: Record<string, string>;
  blob: Blob;
  state: "pending" | "refused";
  attempts: number;
  created_at: number;
  error?: string;
};

export type SendResult = { ok: true } | { ok: false; retry: boolean; message: string };

type Stored = Omit<PhotoJob, "blob"> & { bytes: ArrayBuffer };
interface PhotoDb extends DBSchema {
  photos: { key: string; value: Stored; indexes: { created_at: number } };
}

/** Thrown when the phone already holds as many unsent photos as it may. */
export class PhotoQueueFullError extends Error {
  constructor() {
    super("photo_queue_full");
    this.name = "PhotoQueueFullError";
  }
}

export type PhotoQueue = ReturnType<typeof createPhotoQueue>;

export function createPhotoQueue({
  dbName,
  send,
  maxWaiting = 40,
  isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false,
  now = () => Date.now(),
}: {
  /** One database per app, e.g. "galmee-garage-photos". */
  dbName: string;
  send: (job: PhotoJob) => Promise<SendResult>;
  /** About 12 MB at 300 KB each. */
  maxWaiting?: number;
  isOnline?: () => boolean;
  now?: () => number;
}) {
  let dbp: Promise<IDBPDatabase<PhotoDb>> | null = null;
  const db = () =>
    (dbp ??= openDB<PhotoDb>(dbName, 1, {
      upgrade(d) {
        d.createObjectStore("photos", { keyPath: "id" }).createIndex("created_at", "created_at");
      },
    }));
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((l) => l());
  const toJob = ({ bytes, ...rest }: Stored): PhotoJob => ({ ...rest, blob: new Blob([bytes], { type: "image/jpeg" }) });
  let running: Promise<{ sent: string[] }> | null = null;

  const list = async (record?: string): Promise<PhotoJob[]> => {
    const all = await (await db()).getAllFromIndex("photos", "created_at");
    return (record ? all.filter((p) => p.record === record) : all).map(toJob);
  };

  async function run(): Promise<{ sent: string[] }> {
    const sent: string[] = [];
    // The ids are read once: a photo added meanwhile is taken by the call that added it.
    const ids = (await (await db()).getAllFromIndex("photos", "created_at")).filter((p) => p.state === "pending").map((p) => p.id);
    for (const id of ids) {
      if (!isOnline()) break;
      const stored = await (await db()).get("photos", id);
      if (!stored || stored.state !== "pending") continue;
      let res: SendResult;
      try {
        res = await send(toJob(stored));
      } catch (e) {
        res = { ok: false, retry: true, message: e instanceof Error ? e.message : String(e) };
      }
      const d = await db();
      if (res.ok) {
        await d.delete("photos", id);
        sent.push(id);
      } else {
        // Removed by hand while it was on its way: do not bring it back.
        if (await d.get("photos", id)) {
          await d.put("photos", { ...stored, attempts: stored.attempts + 1, error: res.message, state: res.retry ? "pending" : "refused" });
        }
      }
      changed();
      // No answer from the server: the next photo would fail the same way. A refused one does not hold up the rest.
      if (!res.ok && res.retry) break;
    }
    return { sent };
  }

  return {
    /** Keeps the photo on the phone. Send it with `sendAll`. */
    async add(input: { id: string; record: string; path: string; meta?: Record<string, string>; blob: Blob }): Promise<void> {
      const d = await db();
      if ((await d.count("photos")) >= maxWaiting) throw new PhotoQueueFullError();
      const { blob, meta = {}, ...rest } = input;
      await d.put("photos", { ...rest, meta, bytes: await blob.arrayBuffer(), state: "pending", attempts: 0, created_at: now() });
      askToKeep();
      changed();
    },
    list,
    async count(): Promise<number> {
      return (await db()).count("photos");
    },
    /** Sends what waits, oldest first. Calls made while one is running share it, then look once more for newer photos. */
    async sendAll(): Promise<{ sent: string[] }> {
      if (running) {
        const first = await running;
        const again = await (running ?? (running = run().finally(() => (running = null))));
        return { sent: [...new Set([...first.sent, ...again.sent])] };
      }
      running = run().finally(() => (running = null));
      return running;
    },
    /** Puts a refused photo back in line. */
    async retry(id: string): Promise<void> {
      const d = await db();
      const p = await d.get("photos", id);
      if (p) await d.put("photos", { ...p, state: "pending", error: undefined });
      changed();
    },
    /** Forgets a photo that is still on the phone. */
    async remove(id: string): Promise<void> {
      await (await db()).delete("photos", id);
      changed();
    },
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async close(): Promise<void> {
      if (dbp) (await dbp).close();
      dbp = null;
    },
  };
}

type ServerError = { message: string; status?: number | string; statusCode?: number | string; code?: string };

/** The small part of the Supabase client a sender needs, so tests can pass a fake. */
export interface PhotoClient {
  storage: {
    from(bucket: string): {
      upload(path: string, body: Blob, opts: { contentType: string; upsert: boolean; cacheControl?: string }): Promise<{ error: ServerError | null }>;
    };
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ error: ServerError | null; status?: number }>;
}

/** No answer, a busy server or an expired session: try again later. Anything else was a decision. */
export function shouldRetry(error: ServerError, status?: number): boolean {
  const s = Number(status ?? error.statusCode ?? error.status);
  if (!Number.isFinite(s) || s === 0) return !error.code;
  return s === 401 || s === 408 || s === 429 || s >= 500;
}

const alreadyThere = (e: ServerError) => Number(e.statusCode ?? e.status) === 409 || /already exists|duplicate/i.test(e.message);

/** Uploads the file, then calls the app's RPC. `args` turns the photo into the RPC's arguments. */
export function photoSender({ client, bucket, rpc, args }: { client: PhotoClient; bucket: string; rpc: string; args: (job: PhotoJob) => Record<string, unknown> }) {
  return async (job: PhotoJob): Promise<SendResult> => {
    const up = await client.storage.from(bucket).upload(job.path, job.blob, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
    if (up.error && !alreadyThere(up.error)) return { ok: false, retry: shouldRetry(up.error), message: up.error.message };
    const res = await client.rpc(rpc, args(job));
    if (res.error) return { ok: false, retry: shouldRetry(res.error, res.status), message: res.error.message };
    return { ok: true };
  };
}

export type PhotoStrings = {
  take: string;
  preparing: string;
  use: string;
  again: string;
  cancel: string;
  preview: string;
  waiting: (n: number) => string;
  problem: Record<"not_an_image" | "too_large" | "full" | "failed", string>;
};

const STRINGS: Record<"am" | "om" | "en", PhotoStrings> = {
  en: {
    take: "Take photo",
    preparing: "Preparing the photo…",
    use: "Use this photo",
    again: "Take again",
    cancel: "Cancel",
    preview: "The photo just taken",
    waiting: (n) => (n === 1 ? "1 photo is on this phone. It will be sent when the network is back." : `${n} photos are on this phone. They will be sent when the network is back.`),
    problem: {
      not_an_image: "This file is not a photo.",
      too_large: "This photo cannot be made small enough. Take it again.",
      full: "Too many photos are waiting on this phone. Find a network and let them go out first.",
      failed: "The photo could not be kept on this phone. Free some space and try again.",
    },
  },
  am: {
    take: "ፎቶ አንሳ",
    preparing: "ፎቶው እየተዘጋጀ ነው…",
    use: "ይህን ፎቶ ተጠቀም",
    again: "እንደገና አንሳ",
    cancel: "ተው",
    preview: "አሁን የተነሳው ፎቶ",
    waiting: (n) => `${n} ፎቶ በዚህ ስልክ ላይ አለ። ኔትወርክ ሲመለስ ይላካል።`,
    problem: {
      not_an_image: "ይህ ፋይል ፎቶ አይደለም።",
      too_large: "ይህን ፎቶ ማሳነስ አልተቻለም። እንደገና ያንሱ።",
      full: "በዚህ ስልክ ብዙ ፎቶዎች እየጠበቁ ናቸው። ኔትወርክ ፈልገው መጀመሪያ እነሱ እንዲላኩ ያድርጉ።",
      failed: "ፎቶውን በስልኩ ላይ ማስቀመጥ አልተቻለም። ቦታ ነጻ አድርገው እንደገና ይሞክሩ።",
    },
  },
  om: {
    take: "Suuraa kaasi",
    preparing: "Suuraan qophaa'aa jira…",
    use: "Suuraa kana fayyadami",
    again: "Irra deebi'i kaasi",
    cancel: "Dhiisi",
    preview: "Suuraa amma kaafame",
    waiting: (n) => `Suuraan ${n} bilbila kana irra jira. Yeroo neetworkiin deebi'u ni ergama.`,
    problem: {
      not_an_image: "Faayiliin kun suuraa miti.",
      too_large: "Suuraa kana xiqqeessuun hin danda'amne. Irra deebi'i kaasi.",
      full: "Suuraaleen baay'een bilbila kana irratti eegaa jiru. Neetworkii barbaadii dura isaan haa ergaman.",
      failed: "Suuraa bilbila irratti olkaa'uun hin danda'amne. Iddoo bilisa godhii irra deebi'ii yaali.",
    },
  },
};

/** The string table for a language; anything unknown falls back to English. */
export function photoStrings(lang: string): PhotoStrings {
  return STRINGS[lang as keyof typeof STRINGS] ?? STRINGS.en;
}
