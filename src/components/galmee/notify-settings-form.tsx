"use client";

import { useId, useState, useTransition } from "react";
import { BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EthLang } from "@/lib/galmee/eth-calendar";
import {
  NOTIFY_STRINGS,
  OBSERVANCES,
  QUIET_FROM_OPTIONS,
  QUIET_TO_OPTIONS,
  type NotifySettings,
  type Observance,
} from "@/lib/galmee/notify-settings";

const selectClass =
  "num h-12 w-full rounded-md border bg-background px-3 text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60";

/**
 * Galmee kit: the business's message times (quiet hours + holidays it keeps). Owners and managers edit; everyone
 * else sees the values read-only. `onSave` is the app's server action (it calls `tenant_notify_settings_set`) and
 * answers true when saved.
 */
export function NotifySettingsForm({
  initial,
  lang,
  canEdit,
  onSave,
}: {
  initial: NotifySettings;
  lang: EthLang;
  canEdit: boolean;
  onSave: (settings: NotifySettings) => Promise<boolean>;
}) {
  const s = NOTIFY_STRINGS[lang];
  const id = useId();
  const [form, setForm] = useState<NotifySettings>(initial);
  const [status, setStatus] = useState<"idle" | "saved" | "error" | "offline">("idle");
  const [pending, startTransition] = useTransition();
  const changed =
    form.quietFrom !== initial.quietFrom || form.quietTo !== initial.quietTo || form.observance !== initial.observance;

  function set(patch: Partial<NotifySettings>) {
    setForm((f) => ({ ...f, ...patch }));
    setStatus("idle");
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    startTransition(async () => {
      try {
        setStatus((await onSave(form)) ? "saved" : "error");
      } catch {
        setStatus("offline");
      }
    });
  }

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-3 rounded-lg border bg-card p-4">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="flex items-center gap-2 font-semibold">
          <BellOff className="size-5 text-muted-foreground" aria-hidden />
          {s.title}
        </h2>
        <p className="text-sm text-muted-foreground">{s.intro}</p>
      </div>
      <form onSubmit={submit} className="grid gap-4">
        <fieldset className="grid gap-2" disabled={!canEdit || pending}>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-sm font-medium" htmlFor={`${id}-from`}>
              {s.quietFrom}
              <select
                id={`${id}-from`}
                value={form.quietFrom}
                onChange={(e) => set({ quietFrom: e.target.value })}
                className={selectClass}
              >
                {QUIET_FROM_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium" htmlFor={`${id}-to`}>
              {s.quietTo}
              <select
                id={`${id}-to`}
                value={form.quietTo}
                onChange={(e) => set({ quietTo: e.target.value })}
                className={selectClass}
              >
                {QUIET_TO_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-sm text-muted-foreground">{s.quietHint}</p>
        </fieldset>

        <fieldset className="grid gap-2" disabled={!canEdit || pending}>
          <legend className="mb-1 text-sm font-medium">{s.holidaysLabel}</legend>
          {OBSERVANCES.map((o: Observance) => (
            <label
              key={o}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
            >
              <input
                type="radio"
                name={`${id}-observance`}
                value={o}
                checked={form.observance === o}
                onChange={() => set({ observance: o })}
                className="size-4 shrink-0 accent-primary"
              />
              <span className="text-sm">{s.observance[o]}</span>
            </label>
          ))}
          <p className="text-sm text-muted-foreground">{s.holidaysHint}</p>
        </fieldset>

        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending || !changed} className="h-12">
              {pending ? s.saving : s.save}
            </Button>
            <p role="status" aria-live="polite" className="text-sm">
              {status === "saved" ? s.saved : status === "error" ? s.error : status === "offline" ? s.offline : ""}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{s.readOnly}</p>
        )}
      </form>
    </section>
  );
}
