"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getPhotoQueue } from "@/lib/photo-store";

/** Sends parcel photos that wait on this phone: now, when the network is back, when the app is opened again, and every minute. */
export function PhotoSync({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  useEffect(() => {
    const send = () => {
      if (document.visibilityState === "hidden") return;
      getPhotoQueue(tenantId)
        .sendAll()
        .then(({ sent }) => {
          if (sent.length > 0) router.refresh();
        })
        .catch(() => {}); // storage switched off (private window): nothing can be waiting
    };
    send();
    window.addEventListener("online", send);
    window.addEventListener("focus", send);
    const id = setInterval(send, 60_000);
    return () => {
      window.removeEventListener("online", send);
      window.removeEventListener("focus", send);
      clearInterval(id);
    };
  }, [tenantId, router]);
  return null;
}
