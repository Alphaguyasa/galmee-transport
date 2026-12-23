"use client";

import { useRef, useState } from "react";
import { LogOut } from "lucide-react";
import { forgetPages, logoutBlock, logoutText } from "@/lib/galmee/page-cache";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Log out for a shared phone: waits until everything recorded without a network is sent, removes the kept pages,
 * then ends the session. `waiting` counts what is still on this phone (offline queue, photos).
 */
export function LogoutForm({
  action,
  waiting,
  label,
  lang,
  variant,
}: {
  action: () => Promise<void>;
  waiting: () => Promise<number>;
  label: string;
  lang: string;
  variant: "side" | "header";
}) {
  const ready = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (ready.current) return; // second pass: the server action runs
    const form = event.currentTarget;
    event.preventDefault();
    setBusy(true);
    try {
      const count = await waiting().catch(() => 0); // no storage in this browser: nothing can be waiting
      const block = logoutBlock(count, navigator.onLine);
      setMessage(block ? logoutText(block, count, lang) : null);
      if (block) return;
      await forgetPages().catch(() => undefined);
      ready.current = true;
      form.requestSubmit(); // dispatches the submit event synchronously
      ready.current = false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <form action={action} onSubmit={(e) => void onSubmit(e)} className={variant === "side" ? "grid gap-2" : undefined}>
      {variant === "side" ? (
        <Button variant="outline" size="sm" className="w-full" disabled={busy} aria-busy={busy}>
          <LogOut aria-hidden />
          {label}
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          disabled={busy}
          aria-busy={busy}
          className="text-primary-foreground hover:bg-white/15 hover:text-primary-foreground"
        >
          <LogOut aria-hidden />
        </Button>
      )}
      {message ? (
        <p
          role="alert"
          className={cn(
            "rounded-md border border-owed bg-card p-3 text-sm text-foreground",
            variant === "header" && "fixed inset-x-4 top-18 z-40 shadow-md",
          )}
        >
          {message}
        </p>
      ) : null}
    </form>
  );
}
