"use client";

import { useState } from "react";
import { Check, Copy, MessageSquareText, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { smsHref, telegramShareHref } from "@/lib/share-links";

/**
 * A ready message with send-by-SMS (from the phone's own SMS app), share and copy.
 */
export function MessageShare({ text, phone }: { text: string; phone: string | null }) {
  const t = useTranslations("share");
  const fieldId = "share-text";
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  async function share(event: React.MouseEvent<HTMLAnchorElement>) {
    if (typeof navigator.share !== "function") return;
    event.preventDefault();
    try {
      await navigator.share({ text });
    } catch {
      // Closed the share sheet: nothing to do.
    }
  }

  return (
    <div className="grid gap-3">
      <label htmlFor={fieldId} className="text-sm text-muted-foreground">
        {t("preview")}
      </label>
      <textarea
        id={fieldId}
        readOnly
        value={text}
        rows={6}
        className="w-full min-w-0 resize-none rounded-md border border-input bg-muted px-3 py-2 text-sm"
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {phone ? (
          <a href={smsHref(phone, text)} className={buttonVariants({ size: "lg" })}>
            <MessageSquareText aria-hidden />
            {t("sms")}
          </a>
        ) : null}
        <a href={telegramShareHref(text)} target="_blank" rel="noopener noreferrer" onClick={share} className={buttonVariants({ variant: phone ? "outline" : "default", size: "lg" })}>
          <Send aria-hidden />
          {t("share")}
        </a>
        <Button type="button" variant="outline" size="lg" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? t("copied") : t("copy")}
        </Button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {copied ? t("copied") : ""}
      </p>
    </div>
  );
}
