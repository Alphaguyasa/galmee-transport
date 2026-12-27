"use client";

import { startTransition, useActionState, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { logFuelAction, type FuelState } from "@/actions/fuel";
import { ClientRefInput } from "@/components/galmee/client-ref-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addisToday } from "@/lib/day";
import { fuelVerdict, pctAbove, suggestCost } from "@/lib/fuel";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { typedNumber } from "@/lib/galmee/typed-number";
import { useBilling } from "@/lib/galmee/use-billing";
import { getOffline } from "@/lib/offline";
import { transportErrorKey } from "@/lib/transport-errors";
import { isNetworkFailure } from "@/lib/transport-offline";
import { offlineCall } from "@/lib/transport-offline-forms";
import { steady } from "@/lib/galmee/steady";
import { DateField, selectClass } from "./fields";

export type FuelBus = { id: string; label: string; last: { litres: number; cost: number; odoKm: number | null } | null };

type State = (NonNullable<FuelState> & { queued?: boolean }) | undefined;

/**
 * One fill: bus, litres, birr, odometer. The birr is offered at the price of the bus's last fill until someone types
 * it. The answer says at once when the fill is far above the bus's usual. Without a network the fill waits on the
 * phone like a ticket and is judged when it is sent.
 */
export function FuelForm({ buses, stations, today, minDay, initialBus }: { buses: FuelBus[]; stations: string[]; today: string; minDay: string; initialBus?: string }) {
  const t = useTranslations("fuel");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const [busId, setBusId] = useState(initialBus ?? buses[0]?.id ?? "");
  const [litres, setLitres] = useState("");
  const [cost, setCost] = useState("");
  const [costTyped, setCostTyped] = useState(false);
  const [round, setRound] = useState(0);
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  // A page kept on the phone still carries the day it was made; the fill is of the phone's today.
  const now = useSyncExternalStore(() => () => {}, addisToday, () => today);
  const last = buses.find((b) => b.id === busId)?.last ?? null;

  const offer = (l: string, bus: string) => {
    if (costTyped) return;
    const s = suggestCost(typedNumber(l) ?? 0, buses.find((b) => b.id === bus)?.last ?? null);
    setCost(s === null ? "" : String(s));
  };

  function clear() {
    setClientRef(crypto.randomUUID());
    setLitres("");
    setCost("");
    setCostTyped(false);
    setRound((r) => r + 1);
  }

  async function submit(prev: State, formData: FormData): Promise<State> {
    const call = offlineCall("fuel", formData);
    if ("error" in call) return { error: call.error };
    const { engine } = getOffline();
    if (navigator.onLine && engine.getState().pending === 0) {
      try {
        const result = await logFuelAction(prev, formData);
        if (!result?.error) clear();
        return result;
      } catch (e) {
        if (!isNetworkFailure(e)) throw e;
      }
    }
    const result = await engine.callOrQueue(call.rpc, call.args).catch((e: unknown) => {
      if (e instanceof QueueClosedError) return null;
      throw e;
    });
    if (!result) return { error: "locked" };
    if (result.status === "rejected") return { error: transportErrorKey(result.error.message) };
    clear();
    if (result.status === "queued") return { queued: true };
    router.refresh();
    return { verdict: fuelVerdict(result.data) };
  }

  const { locked } = useBilling();
  const [state, formAction, pending] = useActionState(steady(submit), undefined);
  const above = state?.verdict?.flagged ? pctAbove(state.verdict.rate, state.verdict.usual) : null;

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        // Not `action={...}`: React would empty the odometer and the note after a refused fill.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <ClientRefInput value={clientRef} />
      <div className="grid gap-2">
        <Label htmlFor="bus">{t("bus")}</Label>
        <select
          id="bus"
          name="bus"
          className={selectClass}
          value={busId}
          onChange={(e) => {
            setBusId(e.target.value);
            offer(litres, e.target.value);
          }}
        >
          {buses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid content-start gap-2">
          <Label htmlFor="litres">{t("litres")}</Label>
          <Input
            id="litres"
            name="litres"
            inputMode="decimal"
            autoComplete="off"
            required
            className="num"
            value={litres}
            onChange={(e) => {
              setLitres(e.target.value);
              offer(e.target.value, busId);
            }}
          />
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="cost">{t("cost")}</Label>
          <Input
            id="cost"
            name="cost"
            inputMode="decimal"
            autoComplete="off"
            required
            className="num"
            value={cost}
            aria-describedby={!costTyped && cost ? "cost-hint" : undefined}
            onChange={(e) => {
              setCost(e.target.value);
              setCostTyped(e.target.value !== "");
            }}
          />
          {!costTyped && cost ? <p id="cost-hint" className="text-sm text-muted-foreground">{t("costHint")}</p> : null}
        </div>
      </div>
      <div key={round} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="odo">{t("odo")}</Label>
          <Input id="odo" name="odo" inputMode="numeric" autoComplete="off" className="num" aria-describedby="odo-hint" />
          <p id="odo-hint" className="num text-sm text-muted-foreground">
            {last?.odoKm ? t("odoLast", { km: last.odoKm.toLocaleString("en-US") }) : t("odoWhy")}
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="station">{t("station")}</Label>
          <Input id="station" name="station" maxLength={60} autoComplete="off" list="fuel-stations" />
          <datalist id="fuel-stations">
            {stations.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <DateField key={now} name="day" label={t("day")} defaultValue={now} min={minDay} />
        <div className="grid gap-2">
          <Label htmlFor="note">{t("note")}</Label>
          <Input id="note" name="note" maxLength={120} autoComplete="off" />
        </div>
      </div>
      <div aria-live="polite" className="grid gap-2 empty:hidden">
        {locked || state?.error ? <p role="alert" className="text-sm text-destructive">{tErrors(state?.error ?? "locked")}</p> : null}
        {state?.queued ? <p className="rounded-md bg-band p-3 text-sm">{tCommon("savedOffline")}</p> : null}
        {state?.verdict ? (
          state.verdict.flagged ? (
            <p className="flex items-start gap-2 rounded-md border border-urgent/40 bg-urgent/10 p-3 text-sm font-semibold">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-urgent" />
              {t("savedHigh", { pct: above ?? 0 })}
            </p>
          ) : (
            <p className="rounded-md bg-accent p-3 text-sm font-semibold text-accent-foreground">{t("saved")}</p>
          )
        ) : null}
      </div>
      <Button type="submit" size="lg" disabled={pending || locked} aria-busy={pending}>
        {t("save")}
      </Button>
    </form>
  );
}
