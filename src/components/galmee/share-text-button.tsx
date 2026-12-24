"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
import { shareButtonStrings } from "@/lib/galmee/balance-share";

/** Hands `text` to the phone's share menu; where there is none, copies it. The app sends nothing itself. */
export function ShareTextButton({ text, lang, label }: { text: string; lang: string; label?: string }) {
  const s = shareButtonStrings(lang);
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function share() {
    setState("idle");
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch (e) {
      // Closing the share menu is not a failure.
      if (!(e instanceof DOMException && e.name === "AbortError")) setState("failed");
    }
  }

  return (
    <span className="inline-flex flex-col items-start">
      <button type="button" onClick={() => void share()} className="inline-flex min-h-12 items-center gap-1.5 text-sm underline underline-offset-4">
        <Share2 className="size-4" aria-hidden />
        {label ?? s.share}
      </button>
      <span aria-live="polite" className="text-sm empty:hidden">
        {state === "copied" ? s.copied : state === "failed" ? s.failed : ""}
      </span>
    </span>
  );
}
