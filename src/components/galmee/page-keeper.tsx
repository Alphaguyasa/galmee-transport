"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { claimPages, createPageKeeper, forgetPages } from "@/lib/galmee/page-cache";

type Props = {
  userId: string;
  always: readonly string[];
  skip?: readonly string[];
  /** Screens kept under their whole address, see KeeperOptions. */
  withQuery?: readonly string[];
  againMs?: number;
};

/**
 * Mount once inside the signed-in frame: keeps the screens a person opens (and the `always` ones) on the phone for
 * use without a network, and first removes those of anyone who was logged in on this phone before.
 */
export function PageKeeper(props: Props) {
  // The address is read in the browser only; without the boundary a static page could not be built.
  return (
    <Suspense fallback={null}>
      <Keeper {...props} />
    </Suspense>
  );
}

function Keeper({ userId, always, skip, withQuery, againMs }: Props) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const address = query && withQuery?.includes(pathname) ? `${pathname}?${query}` : pathname;
  const [keeper] = useState(() => createPageKeeper({ always, skip, withQuery, againMs }));

  useEffect(() => {
    let live = true;
    const keep = () => live && void keeper.keep(address);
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
  }, [keeper, address, userId]);

  return null;
}
