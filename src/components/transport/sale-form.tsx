"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { sellTicketAction } from "@/actions/transport";
import { CashGiven } from "@/components/galmee/cash-given";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { useQueueEntries } from "@/lib/galmee/use-sync-state";
import { useBilling } from "@/lib/galmee/use-billing";
import { getOffline } from "@/lib/offline";
import { formatBirr } from "@/lib/money";
import { splitOutcomes, type SeatOutcome } from "@/lib/seats";
import { transportErrorKey } from "@/lib/transport-errors";
import { isNetworkFailure, queuedSeats, ticketArgs } from "@/lib/transport-offline";
import { cn } from "@/lib/utils";
import { formToObject, saleSchema } from "@/server/validation";
import { SelectField } from "./fields";
import { NameSuggest } from "./name-suggest";

const SALE_FIELDS = ["phone", "name", "method", "channel"] as const;

type SaleState = { error?: string; saved?: number[]; sold?: number[]; refused?: { seat: number; error: string }[] } | undefined;

/**
 * Seat grid and sale form, for one passenger or a family: every ticked seat becomes a ticket of its own. A remount after
 * each sale (key on the sold seats) clears the choice. Every seat keeps its client_ref until it is sold or waiting, so
 * trying again after a refusal or a lost answer sells no seat twice.
 * Without a network the sale waits on this phone and goes out when the network is back; its seats show as waiting so
 * they are not sold twice from this phone.
 */
export function SaleForm({ departure, seats, taken, canOnboard, fare }: { departure: string; seats: number; taken: number[]; canOnboard: boolean; fare: number }) {
  const t = useTranslations("sale");
  const tMethods = useTranslations("methods");
  const tErrors = useTranslations("errors");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [{ queue, engine }] = useState(getOffline);
  const waiting = queuedSeats(useQueueEntries(queue, engine, true), departure);
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const [method, setMethod] = useState("cash");
  const refs = useRef(new Map<number, string>());
  const form = useRef<HTMLFormElement>(null);
  const takenSet = new Set(taken);
  // A seat somebody else sold meanwhile is no longer part of this sale.
  const pick = chosen.filter((s) => !takenSet.has(s) && !waiting.has(s));

  async function sell(prev: SaleState, formData: FormData): Promise<SaleState> {
    const outcomes: SeatOutcome[] = [];
    const many = [...pick].sort((a, b) => a - b);
    for (const seat of many) {
      const clientRef = refs.current.get(seat) ?? crypto.randomUUID();
      refs.current.set(seat, clientRef);
      const parsed = saleSchema.safeParse({ ...formToObject(formData, SALE_FIELDS), departure, seat, clientRef });
      if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
      // Sales already waiting go first, so a new one never overtakes them.
      if (many.length === 1 && navigator.onLine && engine.getState().pending === 0) {
        formData.set("departure", departure);
        formData.set("seat", String(seat));
        formData.set("clientRef", clientRef);
        try {
          return await sellTicketAction(undefined, formData);
        } catch (e) {
          if (!isNetworkFailure(e)) throw e;
        }
      }
      try {
        const result = await engine.callOrQueue("tr_sell_ticket", ticketArgs(parsed.data));
        if (result.status === "rejected") outcomes.push({ seat, result: "refused", error: transportErrorKey(result.error.message) });
        else {
          outcomes.push({ seat, result: result.status === "ok" ? "sold" : "saved" });
          refs.current.delete(seat);
        }
      } catch (e) {
        if (!(e instanceof QueueClosedError)) throw e;
        outcomes.push({ seat, result: "refused", error: "locked" });
      }
    }
    const { sold, saved, refused } = splitOutcomes(outcomes);
    if (sold.length === many.length) {
      router.push(`/departures/${departure}?sold=${sold.join(",")}`);
      return undefined;
    }
    // What was refused stays ticked, so another seat can be picked for that passenger.
    setChosen(refused.map((r) => r.seat));
    if (sold.length > 0) router.refresh();
    // Nobody is left over: the next passenger starts with empty fields.
    if (refused.length === 0) form.current?.reset();
    return { sold, saved, refused };
  }

  const { locked } = useBilling();
  const [state, formAction, pending] = useActionState(sell, undefined);

  return (
    <form
      ref={form}
      onChange={(e) => {
        const field = e.target as EventTarget & { name?: string; value?: string };
        if (field.name === "method") setMethod(field.value ?? "cash");
      }}
      onReset={() => setMethod("cash")}
      className="grid gap-4 pb-16 md:pb-0"
      onSubmit={(e) => {
        // Not `action={...}`: React would empty the name and phone after a refused seat.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-semibold">{t("chooseSeats")}</legend>
        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: seats }, (_, i) => i + 1).map((n) => {
            const isWaiting = !takenSet.has(n) && waiting.has(n);
            const isTaken = takenSet.has(n) || isWaiting;
            return (
              <label
                key={n}
                className={cn(
                  "num flex h-12 items-center justify-center rounded-md border text-base font-semibold",
                  isWaiting
                    ? "border-dashed bg-muted text-muted-foreground"
                    : isTaken ? "bg-muted text-muted-foreground line-through" : "cursor-pointer bg-card has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                )}
              >
                <input
                  type="checkbox"
                  disabled={isTaken}
                  checked={!isTaken && chosen.includes(n)}
                  className="sr-only"
                  onChange={(e) => setChosen(e.target.checked ? [...chosen, n] : chosen.filter((s) => s !== n))}
                  aria-label={isWaiting ? t("seatWaiting", { seat: n }) : isTaken ? t("seatTaken", { seat: n }) : t("seatFree", { seat: n })}
                />
                {n}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor="phone">{t("phone")}</Label>
        <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="0911 234 567" />
        <NameSuggest phoneId="phone" nameId="name" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="name">{t("name")}</Label>
        <Input id="name" name="name" autoComplete="off" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <SelectField name="method" label={t("method")} defaultValue="cash" options={(["cash", "telebirr", "cbe_birr", "bank"] as const).map((m) => ({ value: m, label: tMethods(m) }))} />
        <SelectField
          name="channel"
          label={t("channel")}
          defaultValue={canOnboard ? "onboard" : "office"}
          options={[{ value: "office", label: t("office") }, { value: "onboard", label: t("onboard") }]}
        />
      </div>
      {method === "cash" && pick.length > 0 && fare > 0 ? <CashGiven key={pick.length} total={Math.round(fare * 100) * pick.length / 100} lang={locale} birr={(n) => formatBirr(n, locale)} /> : null}
      {pick.length > 1 ? <p className="text-sm text-muted-foreground">{t("manyHint")}</p> : null}
      {state?.sold?.length || state?.saved?.length ? (
        <div role="status" className="grid gap-1 rounded-md bg-band p-3 text-sm">
          {(state.sold ?? []).map((s) => <p key={s}>{t("soldNote", { seat: s })}</p>)}
          {(state.saved ?? []).map((s) => <p key={s}>{t("savedOffline", { seat: s })}</p>)}
        </div>
      ) : null}
      {state?.refused?.length ? (
        <ul role="alert" className="grid gap-1 text-sm text-destructive">
          {state.refused.map((r) => <li key={r.seat}>{t("seatLabel", { seat: r.seat })}: {tErrors(r.error)}</li>)}
        </ul>
      ) : null}
      {locked || state?.error ? (
        <p role="alert" className="text-sm text-destructive">{tErrors(locked ? "locked" : (state?.error ?? "generic"))}</p>
      ) : null}
      <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-card p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] md:static md:border-0 md:bg-transparent md:p-0">
        <Button type="submit" size="lg" className="w-full" disabled={pending || locked || pick.length === 0} aria-busy={pending}>
          {pick.length === 0 ? t("pickSeatFirst") : pick.length === 1 ? t("sell", { seat: pick[0] }) : t("sellMany", { count: pick.length, amount: formatBirr(fare * pick.length, locale) })}
        </Button>
      </div>
    </form>
  );
}
