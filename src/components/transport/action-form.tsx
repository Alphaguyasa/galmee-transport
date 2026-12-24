"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ActionState } from "@/actions/transport";
import { Button } from "@/components/ui/button";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { useBilling } from "@/lib/galmee/use-billing";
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
  /** Which queueable form this is. */
  offline?: OfflineForm;
  variant?: "default" | "outline" | "destructive";
  className?: string;
  children?: React.ReactNode;
}) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const { locked } = useBilling();
  const form = useRef<HTMLFormElement>(null);
  // Made here and not in the page, a new one after each entry: a page kept on the phone, or a second entry made offline,
  // must not be taken for a repeat of the first.
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const next = () => setClientRef(crypto.randomUUID());

  async function submit(prev: FormState, formData: FormData): Promise<FormState> {
    if (!offline) {
      const result = await action(prev, formData);
      if (result?.done) next();
      return result;
    }
    const call = offlineCall(offline, formData);
    if ("error" in call) return { error: call.error };
    const { engine } = getOffline();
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
    const result = await engine.callOrQueue(call.rpc, call.args).catch((e: unknown) => {
      if (e instanceof QueueClosedError) return null;
      throw e;
    });
    if (!result) return { error: "locked" };
    if (result.status === "rejected") return { error: transportErrorKey(result.error.message) };
    next();
    if (result.status === "queued") return { queued: true };
    router.refresh();
    return { done: true };
  }

  const [state, formAction, pending] = useActionState(steady(submit), undefined);
  useEffect(() => {
    if (state?.done || state?.queued) form.current?.reset();
  }, [state]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    // Not `action={...}`: React would empty the form after a refused save (a wrong phone, a seat that is gone).
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("clientRef", clientRef);
    startTransition(() => formAction(formData));
  }

  return (
    <form ref={form} onSubmit={onSubmit} className={className ?? "grid gap-3"}>
      {children}
      {/* Forms for money say why; for the others the notice on top of the screen does. */}
      {state?.error || (locked && offline) ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state?.error ?? "locked")}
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
      <Button type="submit" size="lg" variant={variant} disabled={pending || locked} aria-busy={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
