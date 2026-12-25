"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { connectMyTelegram, disconnectTelegram } from "@/actions/telegram";
import { ReceiptQr } from "@/components/galmee/receipt-qr";
import { Button } from "@/components/ui/button";

/** Connected chats with Disconnect, and a one-time link + QR to connect (another) phone. */
export function TelegramConnect({ links }: { links: { id: string; since: string }[] }) {
  const t = useTranslations("telegram");
  const [pending, startTransition] = useTransition();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function connect() {
    setError(null);
    startTransition(async () => {
      try {
        const r = await connectMyTelegram();
        if (r.ok) setUrl(r.url);
        else setError(t(`errors.${r.code}`));
      } catch {
        setError(t("errors.offline"));
      }
    });
  }

  function disconnect(id: string) {
    setError(null);
    startTransition(async () => {
      try {
        if (!(await disconnectTelegram(id))) setError(t("errors.generic"));
      } catch {
        setError(t("errors.offline"));
      }
    });
  }

  return (
    <div className="grid gap-4">
      <section aria-labelledby="tg-status" className="grid gap-3 rounded-lg border bg-card p-4">
        <h2 id="tg-status" className="font-semibold">
          {links.length ? t("connected") : t("notConnected")}
        </h2>
        {links.length ? (
          <ul className="grid gap-2">
            {links.map((l) => (
              <li key={l.id} className="flex min-h-12 items-center justify-between gap-3 border-t pt-2 first:border-t-0 first:pt-0">
                <span className="text-sm">{t("since", { date: l.since })}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => disconnect(l.id)} disabled={pending}>
                  {t("disconnect")}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("notConnectedHint")}</p>
        )}
      </section>

      {url ? (
        <section aria-labelledby="tg-link" className="grid gap-2 rounded-lg border bg-card p-4 text-center">
          <h2 id="tg-link" className="font-semibold">
            {t("linkTitle")}
          </h2>
          <ReceiptQr value={url} size={168} label={t("qrLabel")} />
          <p className="text-sm">{t("steps")}</p>
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold break-all text-primary underline">
            {t("open")}
          </a>
          <p className="text-xs text-muted-foreground">{t("expiry")}</p>
        </section>
      ) : (
        <Button type="button" size="lg" onClick={connect} disabled={pending} aria-busy={pending || undefined}>
          <Send aria-hidden="true" />
          {pending ? t("making") : links.length ? t("connectAnother") : t("connect")}
        </Button>
      )}

      <p role="status" aria-live="polite" className={error ? "text-sm font-semibold text-destructive" : "sr-only"}>
        {error}
      </p>
    </div>
  );
}
