"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { checkTicketAction, type CheckAnswer } from "@/actions/boarding";
import { QrScanner } from "@/components/galmee/qr-scanner";
import { LateCheckList } from "@/components/transport/late-check-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addisTime } from "@/lib/day";
import { useQueueEntries } from "@/lib/galmee/use-sync-state";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { getOffline } from "@/lib/offline";
import { checkOnPhone, checkProgress, cleanCode, queuedChecks, readOutcome, spacedCode, type CheckOutcome, type ManifestSeat } from "@/lib/ticket-check";
import { transportErrorKey } from "@/lib/transport-errors";
import { isNetworkFailure } from "@/lib/transport-offline";
import { cn } from "@/lib/utils";

type Shown = { outcome: CheckOutcome; onPhone: boolean } | { error: string };

/**
 * The conductor's desk for one departure. With a network the server decides. Without one, the list loaded with this
 * page decides and the check waits on the phone, so a ticket shown twice at this door is still caught.
 */
export function CheckDesk({ departure, list }: { departure: string; list: ManifestSeat[] }) {
  const t = useTranslations("check");
  const locale = useLocale();
  const [{ queue, engine }] = useState(getOffline);
  const waiting = queuedChecks(useQueueEntries(queue, engine, true), departure);
  // Codes passed at this door since the page was loaded, with the time.
  const [done, setDone] = useState<ReadonlyMap<string, string>>(new Map());
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const progress = checkProgress(list, { has: (code) => done.has(code) || waiting.has(code) });

  async function decide(code: string): Promise<Shown> {
    const clientRef = crypto.randomUUID();
    if (navigator.onLine && engine.getState().pending === 0) {
      try {
        const answer: CheckAnswer = await checkTicketAction({ departure, code, clientRef });
        return "error" in answer ? answer : { outcome: answer.outcome, onPhone: false };
      } catch (e) {
        if (!isNetworkFailure(e)) throw e;
      }
    }
    const known = new Map(done);
    for (const c of waiting) if (!known.has(c)) known.set(c, "");
    const local = checkOnPhone(list, known, code);
    if (local.result !== "ok") return { outcome: local, onPhone: true };
    const sent = await engine.callOrQueue("tr_check_ticket", { p_code: code, p_departure: departure, p_client_ref: clientRef });
    if (sent.status === "rejected") return { error: transportErrorKey(sent.error.message) };
    return sent.status === "ok" ? { outcome: readOutcome(sent.data), onPhone: false } : { outcome: local, onPhone: true };
  }

  async function check(raw: string) {
    if (busy) return;
    const code = cleanCode(raw);
    if (!code) {
      setShown({ outcome: { result: "not_found" }, onPhone: false });
      navigator.vibrate?.([80, 60, 80]);
      return;
    }
    setBusy(true);
    try {
      const next = await decide(code);
      setShown(next);
      if ("outcome" in next && next.outcome.result === "ok") {
        setDone((m) => new Map(m).set(code, new Date().toISOString()));
        setTyped("");
      } else navigator.vibrate?.([80, 60, 80]);
    } catch (e) {
      setShown({ error: e instanceof QueueClosedError ? "locked" : "generic" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <LateCheckList departure={departure} />
      <p className="num flex items-baseline justify-between gap-2 rounded-md border bg-card p-3">
        <span className="text-2xl font-bold">{t("count", { checked: progress.checked, sold: progress.sold })}</span>
        <span className="text-sm text-muted-foreground">{t("left", { count: progress.open.length })}</span>
      </p>

      <div role="status" aria-live="assertive" className="empty:hidden">
        {shown ? <Verdict shown={shown} /> : null}
      </div>

      <QrScanner lang={locale} disabled={busy} label={shown ? t("scanNext") : t("scan")} onCode={(c) => void check(c)} onManual={() => inputRef.current?.focus()} />

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void check(typed);
        }}
      >
        <Label htmlFor="code">{t("code")}</Label>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Input
            ref={inputRef}
            id="code"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            maxLength={9}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="num h-12 text-lg font-semibold tracking-widest uppercase"
          />
          <Button type="submit" size="lg" disabled={busy || typed.trim() === ""} aria-busy={busy}>{t("check")}</Button>
        </div>
      </form>

      {progress.open.length > 0 ? (
        <details className="rounded-md border bg-card p-3">
          <summary className="flex min-h-10 cursor-pointer items-center font-semibold">{t("openTitle", { count: progress.open.length })}</summary>
          <p className="pb-2 text-sm text-muted-foreground">{t("openHint")}</p>
          <ul className="grid">
            {progress.open.map((s) => (
              <li key={s.ticketId} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
                <span className="num grid min-w-0">
                  <span className="font-semibold">{t("seat", { seat: s.seat })}</span>
                  <span className="text-sm break-words text-muted-foreground">
                    {[s.name, s.phoneTail ? `…${s.phoneTail}` : null, s.code ? spacedCode(s.code) : t("noCode")].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {s.code ? (
                  <Button type="button" variant="outline" disabled={busy} onClick={() => void check(s.code ?? "")} aria-label={t("boardSeat", { seat: s.seat })}>
                    {t("board")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="rounded-md bg-accent p-3 font-semibold text-accent-foreground">{t("allChecked")}</p>
      )}
    </div>
  );
}

/** The answer, large enough to read in the sun: an icon and words, never colour alone. */
function Verdict({ shown }: { shown: Shown }) {
  const t = useTranslations("check");
  const tErrors = useTranslations("errors");
  if ("error" in shown) {
    return (
      <p className="flex items-start gap-3 rounded-md border bg-card p-4 font-semibold">
        <TriangleAlert aria-hidden className="mt-0.5 size-6 shrink-0 text-urgent" />
        {tErrors(shown.error)}
      </p>
    );
  }
  const { outcome: o, onPhone } = shown;
  const ok = o.result === "ok";
  const Icon = ok ? CircleCheck : o.result === "not_in_list" ? TriangleAlert : CircleX;
  return (
    <div className={cn("grid gap-1 rounded-md p-4", ok ? "bg-money-in text-destructive-foreground" : "bg-destructive text-destructive-foreground")}>
      <p className="flex items-center gap-3 text-2xl font-bold">
        <Icon aria-hidden className="size-8 shrink-0" />
        {o.result === "ok" || o.result === "already" ? t(o.result, { seat: o.seat }) : t(o.result)}
      </p>
      {o.result === "ok" && (o.name || o.phoneTail) ? <p className="num">{[o.name, o.phoneTail ? `…${o.phoneTail}` : null].filter(Boolean).join(" · ")}</p> : null}
      {o.result === "already" && o.at ? <p className="num">{o.by ? t("alreadyBy", { time: addisTime(o.at), name: o.by }) : t("alreadyAt", { time: addisTime(o.at) })}</p> : null}
      {o.result === "wrong_departure" ? <p className="num">{t("belongsTo", { departure: o.departure })}</p> : null}
      {o.result === "not_in_list" ? <p>{t("notInListWhy")}</p> : null}
      {ok && onPhone ? <p className="text-sm">{t("onPhone")}</p> : null}
    </div>
  );
}
