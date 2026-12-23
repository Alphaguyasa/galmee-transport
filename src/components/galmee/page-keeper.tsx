"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { claimPages, createPageKeeper, forgetPages } from "@/lib/galmee/page-cache";

/**
 * Mount once inside the signed-in frame: keeps the screens a person opens (and the `always` ones) on the phone for
 * use without a network, and first removes those of anyone who was logged in on this phone before.
 */
export function PageKeeper({
  userId,
  always,
  skip,
  againMs,
}: {
  userId: string;
  always: readonly string[];
  skip?: readonly string[];
  againMs?: number;
}) {
  const pathname = usePathname();
  const [keeper] = useState(() => createPageKeeper({ always, skip, againMs }));

  useEffect(() => {
    let live = true;
    const keep = () => live && void keeper.keep(pathname);
    const start = async () => {
      if (claimPages(userId, window.localStorage)) await forgetPages().catch(() => undefined);
      keep();
    };
    void start();
    // The very first visit installs the worker; it takes over a moment later.
    navigator.serviceWorker?.addEventListener("controllerchange", keep);
    window.addEventListener("online", keep);
    return () => {
      live = false;
      navigator.serviceWorker?.removeEventListener("controllerchange", keep);
      window.removeEventListener("online", keep);
    };
  }, [keeper, pathname, userId]);

  return null;
}
