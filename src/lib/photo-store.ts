"use client";

import { createPhotoQueue, photoSender, type PhotoClient, type PhotoQueue } from "@/lib/galmee/photo-queue";
import { PARCEL_BUCKET } from "@/lib/parcel-photo";
import { createClient } from "@/lib/supabase/client";

const queues = new Map<string, PhotoQueue>();

/**
 * The parcel photos still on this phone. Each company has its own store: someone who works for two and signs in to the
 * other one does not send photos there, they wait until the first is open again.
 */
export function getPhotoQueue(tenantId: string): PhotoQueue {
  let queue = queues.get(tenantId);
  if (!queue) {
    queue = createPhotoQueue({
      dbName: `galmee-transport-photos-${tenantId}`,
      send: photoSender({
        client: createClient() as unknown as PhotoClient,
        bucket: PARCEL_BUCKET,
        rpc: "tr_attach_parcel_photo",
        args: (j) => ({ p_parcel: j.record, p_path: j.path }),
      }),
    });
    queues.set(tenantId, queue);
  }
  return queue;
}
