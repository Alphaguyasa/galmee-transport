import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { changeDepartureAction } from "@/actions/changes";
import { ActionForm } from "@/components/transport/action-form";
import { DateField, SelectField } from "@/components/transport/fields";
import { Roll } from "@/components/transport/roll";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { listChanges } from "@/server/dal/changes";
import { getSession } from "@/server/dal/session";
import { getDeparture, listSetup } from "@/server/dal/transport";

/** Another bus, driver or time for a planned departure. The tickets already sold stay as they are. */
export default async function ChangeDeparturePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const { profile } = await getSession();
  if (profile.role === "staff") redirect(`/departures/${id}`);
  const [found, setup, changes, t, tSchedule, locale] = await Promise.all([
    getDeparture(id), listSetup(), listChanges(id), getTranslations("changeDeparture"), getTranslations("schedule"), getLocale() as Promise<Locale>,
  ]);
  if (!found || changes === null) notFound();
  const { departure: d, tickets } = found;
  if (d.status !== "scheduled" && d.status !== "boarding") redirect(`/departures/${id}`);
  const highest = Math.max(0, ...tickets.map((x) => x.seat));
  const phones = new Set(tickets.map((x) => x.phone).filter(Boolean)).size;
  // What it has now stays on offer, also when it was switched off in Setup meanwhile.
  const buses = setup.vehicles.filter((v) => v.active || v.id === d.vehicleId);
  const drivers = setup.drivers.filter((x) => x.active || x.id === d.driverId);
  const today = addisToday();
  const day = addisDay(new Date(d.departsAt));
  return (
    <div className="grid gap-4 md:max-w-md">
      <Link href={`/departures/${d.id}`} className="inline-flex min-h-11 items-center justify-self-start text-sm text-primary underline underline-offset-4">
        {t("back")}
      </Link>
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Roll origin={d.origin} destination={d.destination} />
      <p className="num text-sm text-muted-foreground">
        {formatEthiopianDate(day, locale)}, {addisTime(d.departsAt)} · {d.vehicle}
      </p>
      <p className="rounded-md bg-band p-3 text-sm">{tickets.length > 0 ? t("sold", { count: tickets.length, seat: highest }) : t("noneSold")}</p>
      <ActionForm action={changeDepartureAction} submitLabel={t("submit")}>
        <input type="hidden" name="departure" value={d.id} />
        <SelectField
          name="vehicle"
          label={tSchedule("vehicle")}
          defaultValue={d.vehicleId}
          options={buses.map((v) => ({ value: v.id, label: `${v.name ?? v.plate} (${tSchedule("seats", { seats: v.seats })})${v.id !== d.vehicleId && v.seats < highest ? ` · ${t("tooSmall")}` : ""}` }))}
        />
        <SelectField name="driver" label={tSchedule("driver")} defaultValue={d.driverId ?? ""} options={[{ value: "", label: tSchedule("noDriver") }, ...drivers.map((x) => ({ value: x.id, label: x.name }))]} />
        <DateField name="day" label={tSchedule("day")} defaultValue={day} min={day < today ? day : today} />
        <div className="grid gap-2">
          <Label htmlFor="time">{tSchedule("time")}</Label>
          <Input id="time" name="time" type="time" required defaultValue={addisTime(d.departsAt)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="reason">{t("reason")}</Label>
          <Input id="reason" name="reason" required minLength={2} maxLength={200} placeholder={t("reasonPlaceholder")} autoComplete="off" />
        </div>
        {phones > 0 ? (
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="tell" value="1" defaultChecked className="size-5 shrink-0 accent-primary" />
            <span className="text-sm">{t("tell", { count: phones })}</span>
          </label>
        ) : null}
      </ActionForm>
    </div>
  );
}
