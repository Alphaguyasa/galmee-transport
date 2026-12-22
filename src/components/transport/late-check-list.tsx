"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addisTime } from "@/lib/day";
import { lateChecks } from "@/lib/late-checks";
import { spacedCode } from "@/lib/ticket-check";

/**
 * Tickets this phone let on without a network and the server refused afterwards. On the door screen only those of
 * that departure; on the home screen all of them, each with a link to its bus.
 */
export function LateCheckList({ departure }: { departure?: string }) {
  const t = useTranslations("check");
  const all = useSyncExternalStore(lateChecks.subscribe, lateChecks.get, lateChecks.getServer);
  const list = departure ? all.filter((c) => c.departure === departure) : all;
  if (list.length === 0) return null;

  return (
    <section role="alert" aria-labelledby="late-checks" className="grid gap-1 rounded-md border border-urgent/40 bg-urgent/10 p-3">
      <h2 id="late-checks" className="flex items-start gap-2 font-semibold">
        <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-urgent" />
        {t("lateTitle", { count: list.length })}
      </h2>
      <p className="text-sm">{t("lateHint")}</p>
      <ul className="grid">
        {list.map(({ ref, departure: bus, code, letOnAt, outcome: o }) => (
          <li key={ref} className="grid gap-1 border-t border-urgent/40 py-2 text-sm">
            <span className="num font-semibold">
              {o.result === "already" ? t("lateUsed", { seat: o.seat, code: spacedCode(code) }) : t("lateGone", { code: spacedCode(code) })}
            </span>
            {o.result === "already" && o.at ? (
              <span className="num">{o.by ? t("alreadyBy", { time: addisTime(o.at), name: o.by }) : t("alreadyAt", { time: addisTime(o.at) })}</span>
            ) : null}
            {o.result === "wrong_departure" ? <span className="num">{t("belongsTo", { departure: o.departure })}</span> : null}
            <span className="num">{t("lateLetOn", { time: addisTime(letOnAt) })}</span>
            <span className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" className="bg-card" onClick={() => lateChecks.seen(ref)}>{t("lateSeen")}</Button>
              {departure ? null : (
                <Link href={`/departures/${bus}`} className="inline-flex min-h-10 items-center px-2 underline underline-offset-4">{t("lateOpen")}</Link>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
