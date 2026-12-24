"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { foundSoFar, parseTicks } from "@/lib/day-sales";
import { formatBirr } from "@/lib/money";

export type PaymentLine = { id: string; amount: number; time: string; what: string; who: string; seller: string };

const PREFIX = "galmee-transport-payments-";
const KEEP_DAYS = 14;
const listeners = new Set<() => void>();
/** Ticks when the phone's storage is blocked: they last until the app is closed. */
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, ids: string[]) {
  const value = JSON.stringify(ids);
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
    // Only the newest days are kept.
    const old = Object.keys(window.localStorage).filter((k) => k.startsWith(PREFIX)).sort().slice(0, -KEEP_DAYS);
    old.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Kept in memory.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/**
 * The day's payments by phone and bank as a list to tick off against the Telebirr or bank messages. The ticks help one
 * person through the list and stay on this phone; nothing is recorded with the company.
 */
export function PaymentCheck({ tenant, day, groups }: { tenant: string; day: string; groups: { method: string; label: string; total: number; lines: PaymentLine[] }[] }) {
  const t = useTranslations("payments");
  const locale = useLocale() as Locale;
  // The day first, so that the sorted keys are in day order.
  const key = `${PREFIX}${day}-${tenant}`;
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const ticked = useMemo(() => new Set(parseTicks(raw)), [raw]);
  const set = (id: string, on: boolean) => write(key, on ? [...ticked, id] : [...ticked].filter((v) => v !== id));

  return groups.map((g) => {
    const { found, missing } = foundSoFar(g.lines, ticked);
    return (
      <section key={g.method} aria-labelledby={`pay-${g.method}`} className="grid gap-2">
        <h2 id={`pay-${g.method}`} className="flex flex-wrap items-baseline justify-between gap-x-3 text-lg font-bold">
          {g.label}
          <span className="num">{formatBirr(g.total, locale)}</span>
        </h2>
        <p role="status" className="num text-sm font-semibold">
          {missing > 0 ? t("progress", { found, count: g.lines.length, missing: formatBirr(missing, locale) }) : t("allFound", { count: g.lines.length })}
        </p>
        <ul className="divide-y rounded-md border bg-card">
          {g.lines.map((l) => (
            <li key={l.id}>
              <label className="flex min-h-14 cursor-pointer items-start gap-3 p-3 has-[:checked]:bg-money-in/10">
                <input type="checkbox" checked={ticked.has(l.id)} onChange={(e) => set(l.id, e.target.checked)} className="mt-0.5 size-6 shrink-0 accent-primary" />
                <span className="grid min-w-0 flex-1 gap-0.5 text-sm">
                  <span className="num flex flex-wrap items-baseline justify-between gap-x-3 text-base font-semibold">
                    <span>{l.time}</span>
                    <span>{formatBirr(l.amount, locale)}</span>
                  </span>
                  <span className="num break-words">{l.what}</span>
                  {l.who ? <span className="num break-words">{l.who}</span> : null}
                  <span className="break-words text-muted-foreground">{t("soldBy", { name: l.seller })}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
