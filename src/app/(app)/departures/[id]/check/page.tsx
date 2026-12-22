import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { CheckDesk } from "@/components/transport/check-desk";
import { Roll } from "@/components/transport/roll";
import type { Locale } from "@/i18n/config";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { getManifest } from "@/server/dal/ticket-check";
import { getDeparture } from "@/server/dal/transport";

/** At the bus door: scan or type each ticket's code; green lets the passenger on, red says why not. */
export default async function CheckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [found, manifest, t, tErrors, locale] = await Promise.all([
    getDeparture(id), getManifest(id), getTranslations("check"), getTranslations("errors"), getLocale() as Promise<Locale>,
  ]);
  if (!found) notFound();
  const { departure: d } = found;

  return (
    <div className="grid grid-cols-1 gap-4 md:max-w-md">
      <Link href={`/departures/${id}`} className="text-sm text-primary underline-offset-4 hover:underline">{t("back")}</Link>
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Roll origin={d.origin} destination={d.destination} />
      <p className="num text-sm text-muted-foreground">
        {formatEthiopianDate(d.departsAt, locale)} · {addisTime(d.departsAt)} · {d.vehicle}
      </p>
      {!manifest.ok ? (
        <p role="alert" className="rounded-md border bg-card p-3">{tErrors(manifest.error)}</p>
      ) : manifest.data.length === 0 ? (
        <p className="text-muted-foreground">{t("noTickets")}</p>
      ) : (
        <CheckDesk departure={id} list={manifest.data} />
      )}
    </div>
  );
}
