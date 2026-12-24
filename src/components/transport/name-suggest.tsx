"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { UserRoundCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phoneForms } from "@/lib/known-person";

/**
 * Watches a phone field and, once the number is whole, offers the name given with it last time; one tap fills it in.
 * Without a network, or for somebody new, nothing shows and the form is as it was.
 */
export function NameSuggest({ phoneId, nameId }: { phoneId: string; nameId: string }) {
  const t = useTranslations("knownPerson");
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    const phone = document.getElementById(phoneId) as HTMLInputElement | null;
    const field = document.getElementById(nameId) as HTMLInputElement | null;
    if (!phone || !field) return;
    let asked: string | null = null;
    let request: AbortController | undefined;
    const clear = () => {
      request?.abort();
      asked = null;
      setName(null);
    };
    const look = async () => {
      const whole = phoneForms(phone.value)?.[0] ?? null;
      if (whole === asked) return;
      clear();
      if (!whole || !navigator.onLine) return;
      asked = whole;
      request = new AbortController();
      const { signal } = request;
      try {
        const res = await fetch("/people/known", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: whole }), signal });
        const found = res.ok ? ((await res.json()) as { name: string | null }).name : null;
        if (!signal.aborted && found && found !== field.value.trim()) setName(found);
      } catch {
        // Only a help: without an answer the name is typed as before.
      }
    };
    const onInput = () => void look();
    phone.addEventListener("input", onInput);
    phone.form?.addEventListener("reset", clear);
    return () => {
      request?.abort();
      phone.removeEventListener("input", onInput);
      phone.form?.removeEventListener("reset", clear);
    };
  }, [phoneId, nameId]);

  return (
    <div role="status" className="empty:hidden">
      {name ? (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 max-w-full whitespace-normal bg-card text-left"
          onClick={() => {
            const field = document.getElementById(nameId) as HTMLInputElement | null;
            if (field) {
              field.value = name;
              field.focus();
            }
            setName(null);
          }}
        >
          <UserRoundCheck aria-hidden />
          <span className="min-w-0 break-words">{t("use", { name })}</span>
        </Button>
      ) : null}
    </div>
  );
}
