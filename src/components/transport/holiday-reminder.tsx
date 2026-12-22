import Link from "next/link";
import { CalendarDays } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { HOLIDAY_NAMES, HOLIDAY_STRINGS } from "@/lib/galmee/holidays";
import { REMIND_DAYS, travelHolidays } from "@/lib/holiday-plan";

/** On the home screen of owner and manager: the next holiday within three weeks, with a link to the plan for it. */
export function HolidayReminder({ today, locale, label }: { today: string; locale: Locale; label: string }) {
  const next = travelHolidays(today, REMIND_DAYS)[0];
  if (!next) return null;
  const away = Math.round((Date.parse(next.day) - Date.parse(today)) / 86_400_000);
  const s = HOLIDAY_STRINGS[locale];
  const when = away === 0 ? s.today : away === 1 ? s.tomorrow : s.inDays.replace("{n}", String(away));
  return (
    <Link href={`/reports/holidays?day=${next.day}`} className="flex min-h-12 items-center gap-3 rounded-md border bg-card px-3 py-2 hover:bg-muted">
      <CalendarDays aria-hidden className="size-5 shrink-0 text-primary" />
      <span className="grid min-w-0">
        <span className="num font-semibold break-words">{HOLIDAY_NAMES[next.code][locale]} · {when}</span>
        <span className="text-sm text-muted-foreground underline underline-offset-4">{label}</span>
      </span>
    </Link>
  );
}
