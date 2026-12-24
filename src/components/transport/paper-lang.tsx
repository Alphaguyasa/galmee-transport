"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { locales, type Locale } from "@/i18n/config";
import { LANG_NAMES, paperLangCookie } from "@/lib/paper-lang";
import { cn } from "@/lib/utils";

/** The customer's language for papers and texts, whatever the screen is in. The phone remembers it. */
export function PaperLang({ lang }: { lang: Locale }) {
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={t("customerLanguage")} className="flex flex-wrap items-center gap-2 print:hidden">
      <span className="text-sm text-muted-foreground" aria-hidden>
        {t("customerLanguage")}
      </span>
      <span className="inline-flex flex-wrap rounded-md border bg-card p-0.5">
        {locales.map((l) => (
          <button
            key={l}
            type="button"
            lang={l}
            aria-pressed={l === lang}
            disabled={pending}
            onClick={() => {
              document.cookie = paperLangCookie(l);
              start(() => router.refresh());
            }}
            className={cn("inline-flex min-h-11 items-center rounded-sm px-3 text-sm font-semibold", l === lang ? "bg-primary text-primary-foreground" : "text-foreground")}
          >
            {LANG_NAMES[l]}
          </button>
        ))}
      </span>
    </div>
  );
}
