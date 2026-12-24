import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay } from "@/lib/galmee/eth-calendar";
import type { CorrectionDTO } from "@/server/dal/corrections";

/** What stood on a ticket or parcel before, who changed it and when. */
export async function CorrectionLog({ corrections }: { corrections: CorrectionDTO[] }) {
  if (corrections.length === 0) return null;
  const [t, tField, locale] = await Promise.all([getTranslations("correct"), getTranslations("correct.field"), getLocale() as Promise<Locale>]);
  return (
    <section aria-labelledby="corrections-title" className="grid gap-2 md:max-w-md">
      <h2 id="corrections-title" className="text-xl font-bold">{t("log")}</h2>
      <ul className="divide-y rounded-md border bg-card">
        {corrections.map((c) => (
          <li key={c.id} className="grid gap-0.5 p-3 text-sm">
            {Object.entries(c.was).map(([field, value]) => (
              <span key={field} className="num break-words">
                {t("was", { field: tField.has(field) ? tField(field) : field, value: value === null || value === "" ? t("nothing") : String(value) })}
              </span>
            ))}
            <span className="num text-muted-foreground">
              {formatEthiopianDate(addisDay(new Date(c.at)), locale, { withEra: false })}, {addisTime(c.at)}
              {c.byName ? ` · ${c.byName}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
