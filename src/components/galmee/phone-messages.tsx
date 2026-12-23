"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Check, MessageSquare } from "lucide-react";
import { phoneMessageStrings, readSent, smsHref, smsNumber, writeSent, type PhoneMessageGroup } from "@/lib/galmee/phone-messages";
import { cn } from "@/lib/utils";

const CHANGED = "galmee:sent-messages";

/** Lists of messages to send from this phone, one tap each. `scope` keeps businesses and screens apart on a shared phone. */
export function PhoneMessages({ groups, scope, today, lang }: { groups: PhoneMessageGroup[]; scope: string; today: string; lang: string }) {
  const s = phoneMessageStrings(lang);
  const storeKey = `galmee_sent:${scope}`;
  const read = useCallback(() => {
    try {
      return localStorage.getItem(storeKey);
    } catch {
      return null;
    }
  }, [storeKey]);
  const raw = useSyncExternalStore(
    useCallback((onChange) => {
      window.addEventListener(CHANGED, onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener(CHANGED, onChange);
        window.removeEventListener("storage", onChange);
      };
    }, []),
    read,
    () => null,
  );
  const sent = useMemo(() => readSent(raw, today), [raw, today]);

  function mark(key: string, on: boolean) {
    const next = readSent(read(), today);
    if (on) next.set(key, today);
    else next.delete(key);
    try {
      localStorage.setItem(storeKey, writeSent(next));
    } catch {
      // No storage (private mode): the list works, it only forgets.
    }
    window.dispatchEvent(new Event(CHANGED));
  }

  return (
    <div className="grid gap-5">
      <p className="text-sm text-muted-foreground">{s.hint}</p>
      {groups.map((g) => {
        const able = g.rows.filter((r) => smsNumber(r.phone));
        return (
          <section key={g.title} className="grid gap-2" aria-label={g.title}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="text-lg font-semibold">{g.title}</h2>
              <p className="num text-sm text-muted-foreground" aria-live="polite">
                {s.progress(able.filter((r) => sent.has(r.key)).length, able.length)}
              </p>
            </div>
            <ul className="divide-y rounded-md border bg-card">
              {g.rows.map((r) => {
                const number = smsNumber(r.phone);
                const opened = sent.has(r.key);
                return (
                  <li key={r.key} className="grid gap-1 p-3">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                      <div className="grid min-w-0">
                        <span className="font-semibold break-words">{r.name}</span>
                        <span className="num text-sm break-words text-muted-foreground">{r.detail}</span>
                        {number ? null : <span className="text-sm font-semibold text-destructive">{s.noPhone}</span>}
                      </div>
                      {number ? (
                        <a
                          href={smsHref(number, r.text)}
                          onClick={() => mark(r.key, true)}
                          className={cn(
                            "inline-flex min-h-12 items-center gap-2 rounded-md border px-3 text-sm font-semibold focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                            opened ? "bg-card text-muted-foreground" : "border-primary bg-primary text-primary-foreground",
                          )}
                        >
                          <MessageSquare className="size-4 shrink-0" aria-hidden />
                          {opened ? s.again : s.sms}
                          <span className="sr-only">: {r.name}</span>
                        </a>
                      ) : null}
                    </div>
                    {opened ? (
                      <p className="flex flex-wrap items-center gap-x-4 text-sm">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Check className="size-4" aria-hidden />
                          {s.sent}
                        </span>
                        <button type="button" onClick={() => mark(r.key, false)} className="min-h-11 underline underline-offset-4">
                          {s.undo}
                          <span className="sr-only">: {r.name}</span>
                        </button>
                      </p>
                    ) : null}
                    <details>
                      <summary className="cursor-pointer py-1 text-sm text-muted-foreground">{s.show}</summary>
                      <p className="text-sm break-words whitespace-pre-line">{r.text}</p>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
