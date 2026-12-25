"use client";

import { useEffect, useState } from "react";
import { CloudOff, RotateCw, X } from "lucide-react";
import { LOST_EVENT, lostStrings, watchForms, type Lost } from "@/lib/galmee/steady";

/** Mount once inside the signed-in frame: says when a form or button lost its connection (see src/lib/galmee/steady.ts). */
export function NotSent({ lang }: { lang: string }) {
  const [lost, setLost] = useState<Lost | null>(null);
  const s = lostStrings(lang);

  useEffect(() => {
    const stop = watchForms();
    const show = (e: Event) => setLost((e as CustomEvent<Lost>).detail);
    const hide = () => setLost(null);
    window.addEventListener(LOST_EVENT, show);
    document.addEventListener("submit", hide, true);
    return () => {
      stop();
      window.removeEventListener(LOST_EVENT, show);
      document.removeEventListener("submit", hide, true);
    };
  }, []);

  return (
    <div role="alert" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[60] flex justify-center px-4 empty:hidden print:hidden">
      {lost ? (
        <div className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-md border-2 border-foreground bg-card p-3 text-card-foreground shadow-lg">
          <CloudOff className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div className="grid min-w-0 flex-1 justify-items-start gap-2">
            <p className="text-sm font-semibold break-words">{s[lost]}</p>
            {lost === "old" ? (
              <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                <RotateCw className="size-4 shrink-0" aria-hidden />
                {s.reload}
              </button>
            ) : null}
          </div>
          <button type="button" onClick={() => setLost(null)} aria-label={s.close} className="-m-2 grid size-11 shrink-0 place-items-center rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
            <X className="size-5" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
