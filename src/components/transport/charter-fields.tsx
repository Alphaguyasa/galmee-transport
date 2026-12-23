import { useTranslations } from "next-intl";
import { DateField, SelectField } from "@/components/transport/fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addisTime } from "@/lib/day";
import { addisDay } from "@/lib/galmee/eth-calendar";
import type { CharterDTO } from "@/server/dal/charters";
import type { listSetup } from "@/server/dal/transport";

function Field({ name, label, ...input }: { name: string; label: string } & Omit<React.ComponentProps<typeof Input>, "name" | "id">) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} autoComplete="off" {...input} />
    </div>
  );
}

/** What is asked about a hire, for a new one and for changing one. */
export function CharterFields({ charter, setup, today }: { charter: CharterDTO | null; setup: Awaited<ReturnType<typeof listSetup>>; today: string }) {
  const t = useTranslations("charters");
  const buses = setup.vehicles.filter((v) => v.active || v.id === charter?.vehicleId);
  const drivers = setup.drivers.filter((d) => d.active || d.id === charter?.driverId);
  const startDay = charter ? addisDay(new Date(charter.startsAt)) : today;
  const endDay = charter ? addisDay(new Date(charter.endsAt)) : today;
  return (
    <>
      <input type="hidden" name="charter" value={charter?.id ?? ""} />
      <Field name="name" label={t("name")} required minLength={2} maxLength={120} defaultValue={charter?.name} placeholder={t("namePlaceholder")} />
      <Field name="phone" label={t("phone")} type="tel" inputMode="tel" required defaultValue={charter?.phone} />
      <Field name="pickup" label={t("pickup")} required minLength={2} maxLength={120} defaultValue={charter?.pickup} />
      <Field name="destination" label={t("destination")} required minLength={2} maxLength={120} defaultValue={charter?.destination} />
      <DateField name="startDay" label={t("startDay")} defaultValue={startDay} min={startDay < today ? startDay : today} />
      <Field name="startTime" label={t("startTime")} type="time" required defaultValue={charter ? addisTime(charter.startsAt) : undefined} />
      <DateField name="endDay" label={t("endDay")} defaultValue={endDay} min={startDay < today ? startDay : today} />
      <Field name="endTime" label={t("endTime")} type="time" required defaultValue={charter ? addisTime(charter.endsAt) : undefined} />
      <SelectField name="vehicle" label={t("bus")} defaultValue={charter?.vehicleId ?? ""} options={[{ value: "", label: t("busLater") }, ...buses.map((v) => ({ value: v.id, label: `${v.name ?? v.plate} (${t("seats", { count: v.seats })})` }))]} />
      <SelectField name="driver" label={t("driver")} defaultValue={charter?.driverId ?? ""} options={[{ value: "", label: t("busLater") }, ...drivers.map((d) => ({ value: d.id, label: d.name }))]} />
      <Field name="price" label={t("price")} inputMode="decimal" required defaultValue={charter?.price} />
      <Field name="note" label={t("note")} maxLength={300} defaultValue={charter?.note ?? ""} placeholder={t("notePlaceholder")} />
    </>
  );
}
