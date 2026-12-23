"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ActionState } from "@/actions/transport";
import { Button } from "@/components/ui/button";
import { getOffline } from "@/lib/offline";
import { transportErrorKey } from "@/lib/transport-errors";
import { isNetworkFailure } from "@/lib/transport-offline";
import { offlineCall, type OfflineForm } from "@/lib/transport-offline-forms";
import { steady } from "@/lib/galmee/steady";

type FormState = (NonNullable<ActionState> & { queued?: boolean }) | undefined;

/**
 * Form bound to a server action: shows the translated error and a success note.
 * With `offline`, the form's money RPC waits on the phone when there is no network
 * (or older entries are still waiting) and is sent later with the same client_ref.
 */
export function ActionForm({
  action,
  submitLabel,
  doneLabel,
  offline,
  variant = "default",
  className,
  children,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  doneLabel?: string;
  /** Which queueable form this is; the form must carry a `clientRef` field. */
  offline?: OfflineForm;
  variant?: "default" | "outline" | "destructive";
  className?: string;
  children?: React.ReactNode;
}) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");
  const router = useRouter();
  // A fresh ref per submission, kept here so a second entry made offline is not taken for a repeat of the first.
  const [clientRef, setClientRef] = useState(() => (offline ? crypto.randomUUID() : ""));

  async function submit(prev: FormState, formData: FormData): Promise<FormState> {
    if (!offline) return action(prev, formData);
    formData.set("clientRef", clientRef);
    const call = offlineCall(offline, formData);
    if ("error" in call) return { error: call.error };
    const { engine } = getOffline();
    const next = () => setClientRef(crypto.randomUUID());
    if (navigator.onLine && engine.getState().pending === 0) {
      try {
        const result = await action(prev, formData);
        if (!result?.error) next();
        if (result?.next) router.push(result.next);
        return result;
      } catch (e) {
        if (!isNetworkFailure(e)) throw e;
      }
    }
    const result = await engine.callOrQueue(call.rpc, call.args);
    if (result.status === "rejected") return { error: transportErrorKey(result.error.message) };
    next();
    if (result.status === "queued") return { queued: true };
    router.refresh();
    return { done: true };
  }

  const [state, formAction, pending] = useActionState(steady(submit), undefined);
  return (
    <form action={formAction} className={className ?? "grid gap-3"}>
      {children}
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
      {state?.done && doneLabel ? (
        <p role="status" className="text-sm text-muted-foreground">
          {doneLabel}
        </p>
      ) : null}
      {state?.queued ? (
        <p role="status" className="rounded-md bg-band p-3 text-sm">
          {tCommon("savedOffline")}
        </p>
      ) : null}
      <Button type="submit" size="lg" variant={variant} disabled={pending} aria-busy={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
