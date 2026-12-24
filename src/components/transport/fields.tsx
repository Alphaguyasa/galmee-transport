"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { EthDateFields } from "@/components/galmee/period-picker";
import { addisDay, isoToEth, shiftDay } from "@/lib/galmee/eth-calendar";
import { fieldsToDay } from "@/lib/galmee/period-picker";
import { Label } from "@/components/ui/label";

export const selectClass =
  "h-12 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/**
 * A day picked in the Ethiopian calendar (day, month, year selects from the shared kit), with the full Ethiopian
 * date under it; the form gets the matching Gregorian day in a hidden input named `name`.
 * Years run from next year back, so departures can cross the Ethiopian new year; `yearsAhead` starts them later.
 */
export function DateField({ name, label, defaultValue, min, yearsAhead = 1 }: { name: string; label: string; defaultValue: string; min?: string; yearsAhead?: number }) {
  const locale = useLocale() as Locale;
  const t = useTranslations("common");
  const [value, setValue] = useState(/^\d{4}-\d{2}-\d{2}$/.test(defaultValue) ? defaultValue : (min ?? addisDay()));
  const early = Boolean(min && value < min);
  return (
    <div className="grid gap-2">
      <input type="hidden" name={name} value={value} />
      <EthDateFields legend={label} lang={locale} today={shiftDay(addisDay(), 366 * yearsAhead)} value={isoToEth(value)} onChange={(e) => setValue(fieldsToDay(e))} />
      <p className={`num text-sm ${early ? "font-semibold text-destructive" : "text-muted-foreground"}`} aria-live="polite">
        {early && min ? t("dayFrom", { date: formatEthiopianDate(min, locale) }) : formatEthiopianDate(value, locale)}
      </p>
    </div>
  );
}

export function SelectField({
  name,
  label,
  defaultValue,
  options,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} defaultValue={defaultValue} className={selectClass}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
