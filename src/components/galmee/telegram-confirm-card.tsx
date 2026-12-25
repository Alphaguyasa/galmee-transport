"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageCircleQuestion, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  minutesLeft,
  telegramConfirmStrings,
  type ConfirmResult,
  type PendingChat,
} from "@/lib/galmee/telegram-confirm";

/**
 * Telegram chats that opened this person's link and wait for a yes before they get anything.
 * Shows what Telegram calls the chat, so a link that reached someone else is refused instead of
 * connected. The app passes its server action; "Check again" refreshes the page for a chat that
 * opened the link after the page loaded.
 */
export function TelegramConfirmCard({
  lang,
  chats,
  now,
  onDecide,
}: {
  lang: string;
  chats: PendingChat[];
  /** The server's clock when the page was made (ISO), so server and browser print the same minutes. */
  now: string;
  onDecide: (id: string, accept: boolean) => Promise<ConfirmResult>;
}) {
  const s = telegramConfirmStrings(lang);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const at = new Date(now);
  const open = chats.filter((c) => minutesLeft(c.expiresAt, at) > 0);

  function decide(id: string, accept: boolean) {
    setMessage(null);
    startTransition(async () => {
      try {
        const r = await onDecide(id, accept);
        if (r.ok) setMessage({ text: r.decision === "accepted" ? s.accepted : s.refused, bad: false });
        else setMessage({ text: s.reasons[r.reason], bad: true });
      } catch {
        setMessage({ text: s.reasons.generic, bad: true });
      }
      router.refresh();
    });
  }

  if (!open.length && !message) return null;

  return (
    <section aria-labelledby="tg-confirm" className="grid gap-3 rounded-lg border-2 border-primary bg-card p-4">
      <h2 id="tg-confirm" className="flex items-center gap-2 font-semibold">
        <MessageCircleQuestion aria-hidden="true" className="size-5 shrink-0 text-primary" />
        {s.title}
      </h2>
      {open.length ? <p className="text-sm text-muted-foreground">{s.hint}</p> : null}
      <ul className="grid gap-3">
        {open.map((c) => (
          <li key={c.id} className="grid gap-2 border-t pt-3 first:border-t-0 first:pt-0">
            <p className="text-sm break-words">
              <span className="font-semibold">{s.wants(c.chatName ?? s.noName, c.kind)}</span>{" "}
              <span className="text-muted-foreground">{s.minutes(minutesLeft(c.expiresAt, at))}</span>
            </p>
            <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
              <Button type="button" onClick={() => decide(c.id, true)} disabled={pending}>
                {s.yes}
              </Button>
              <Button type="button" variant="outline" onClick={() => decide(c.id, false)} disabled={pending}>
                {s.no}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {open.length ? (
        <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => router.refresh()} disabled={pending}>
          <RefreshCw aria-hidden="true" />
          {s.checkAgain}
        </Button>
      ) : null}
      <p role="status" aria-live="polite" className={message ? (message.bad ? "text-sm font-semibold text-owed" : "text-sm font-semibold") : "sr-only"}>
        {message?.text}
      </p>
    </section>
  );
}
