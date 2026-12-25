import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, CreditCard, FileCheck, FileUp, Send, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { setSetupActiveAction, updateDriverAction, updateRouteAction, updateVehicleAction } from "@/actions/setup";
import { addDriverAction, addRouteAction, addVehicleAction, type ActionState } from "@/actions/transport";
import { ActionForm } from "@/components/transport/action-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";
import { listSetup } from "@/server/dal/transport";
import { subscriptionStrings } from "@/lib/galmee/billing-payments";
import { getSession } from "@/server/dal/session";

type FieldProps = { name: string; label: string; /** Set when the page has the field more than once. */ id?: string; required?: boolean; inputMode?: "decimal" | "tel" | "numeric"; type?: string; defaultValue?: string | number };

function Field({ name, label, id = name, required = false, inputMode, type, defaultValue }: FieldProps) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} required={required} inputMode={inputMode} type={type} defaultValue={defaultValue} autoComplete="off" />
    </div>
  );
}

type RowProps = {
  id: string;
  kind: "route" | "vehicle" | "driver";
  active: boolean;
  title: string;
  figure: string;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  hint?: string;
  children: React.ReactNode;
};

/** One line of the setup lists; it opens to change it or to stop using it. */
async function SetupRow({ id, kind, active, title, figure, action, hint, children }: RowProps) {
  const t = await getTranslations("setup");
  return (
    <li className="border-b">
      <details>
        <summary className="flex min-h-12 cursor-pointer flex-wrap items-baseline justify-between gap-x-3 py-3">
          <span className={`min-w-0 break-words ${active ? "" : "text-muted-foreground"}`}>
            {title}
            {active ? "" : ` · ${t("notUsed")}`}
          </span>
          <span className="num flex items-baseline gap-3 text-sm">
            <span className="text-muted-foreground">{figure}</span>
            <span className="text-primary underline underline-offset-4">{t("change")}</span>
          </span>
        </summary>
        <div className="mb-3 grid gap-3 rounded-md border bg-card p-3">
          {/* The new values make a fresh form, so it never shows what was there before. */}
          <ActionForm key={`${title} ${figure}`} action={action} submitLabel={t("save")} doneLabel={t("saved")}>
            <input type="hidden" name="id" value={id} />
            {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
            {children}
          </ActionForm>
          <ActionForm action={setSetupActiveAction} submitLabel={active ? t(`stop_${kind}`) : t("useAgain")} variant="outline">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="active" value={String(!active)} />
          </ActionForm>
        </div>
      </details>
    </li>
  );
}

export default async function SetupPage() {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const [t, tImport, { routes, vehicles, drivers }, locale, tPapers] = await Promise.all([getTranslations("setup"), getTranslations("setupImport"), listSetup(), getLocale() as Promise<Locale>, getTranslations("papers")]);
  const tTelegram = await getTranslations("telegram");

  return (
    <div className="grid gap-8">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Link href="/staff" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <Users className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{t("staffLink")}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <Link href="/telegram" prefetch={false} className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <Send className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{tTelegram("link")}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <Link href="/setup/import" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <FileUp className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{tImport("link")}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <Link href="/papers" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <FileCheck className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{tPapers("title")}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <Link href="/subscription" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <CreditCard className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{subscriptionStrings(locale).title}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <section className="grid gap-3">
        <h2 className="text-xl font-bold">{t("routes")}</h2>
        {routes.length === 0 ? <p className="text-muted-foreground">{t("noRoutes")}</p> : (
          <ul>
            {routes.map((r) => (
              <SetupRow key={r.id} id={r.id} kind="route" active={r.active} title={`${r.origin} → ${r.destination}`} figure={formatBirr(r.fare, locale)} action={updateRouteAction} hint={t("fareHint")}>
                <Field id={`fare-${r.id}`} name="fare" label={t("fare")} required inputMode="decimal" defaultValue={r.fare} />
                <Field id={`origin-${r.id}`} name="origin" label={t("origin")} required defaultValue={r.origin} />
                <Field id={`destination-${r.id}`} name="destination" label={t("destination")} required defaultValue={r.destination} />
              </SetupRow>
            ))}
          </ul>
        )}
        <ActionForm action={addRouteAction} submitLabel={t("addRoute")} doneLabel={t("saved")}>
          <Field name="origin" label={t("origin")} required />
          <Field name="destination" label={t("destination")} required />
          <Field name="fare" label={t("fare")} required inputMode="decimal" />
        </ActionForm>
      </section>
      <section className="grid gap-3">
        <h2 className="text-xl font-bold">{t("vehicles")}</h2>
        {vehicles.length === 0 ? <p className="text-muted-foreground">{t("noVehicles")}</p> : (
          <ul>
            {vehicles.map((v) => (
              <SetupRow key={v.id} id={v.id} kind="vehicle" active={v.active} title={v.name ? `${v.name} · ${v.plate}` : v.plate} figure={t("seatsCount", { seats: v.seats })} action={updateVehicleAction} hint={t("seatsHint")}>
                <Field id={`plate-${v.id}`} name="plate" label={t("plate")} required defaultValue={v.plate} />
                <Field id={`name-${v.id}`} name="name" label={t("vehicleName")} defaultValue={v.name ?? ""} />
                <Field id={`seats-${v.id}`} name="seats" label={t("seats")} required inputMode="numeric" defaultValue={v.seats} />
              </SetupRow>
            ))}
          </ul>
        )}
        <ActionForm action={addVehicleAction} submitLabel={t("addVehicle")} doneLabel={t("saved")}>
          <Field name="plate" label={t("plate")} required />
          <Field name="name" label={t("vehicleName")} />
          <Field name="seats" label={t("seats")} required inputMode="numeric" />
        </ActionForm>
      </section>
      <section className="grid gap-3">
        <h2 className="text-xl font-bold">{t("drivers")}</h2>
        {drivers.length === 0 ? <p className="text-muted-foreground">{t("noDrivers")}</p> : (
          <ul>
            {drivers.map((d) => (
              <SetupRow key={d.id} id={d.id} kind="driver" active={d.active} title={d.name} figure={d.phone ?? ""} action={updateDriverAction}>
                <Field id={`driver-${d.id}`} name="name" label={t("driverName")} required defaultValue={d.name} />
                <Field id={`phone-${d.id}`} name="phone" label={t("phone")} type="tel" inputMode="tel" defaultValue={d.phone ?? ""} />
              </SetupRow>
            ))}
          </ul>
        )}
        <ActionForm action={addDriverAction} submitLabel={t("addDriver")} doneLabel={t("saved")}>
          <Field id="driver-name" name="name" label={t("driverName")} required />
          <Field name="phone" label={t("phone")} type="tel" inputMode="tel" />
        </ActionForm>
      </section>
    </div>
  );
}
