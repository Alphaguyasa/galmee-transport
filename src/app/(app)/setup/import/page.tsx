import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CsvDownloadButton } from "@/components/transport/csv-download-button";
import { SetupImportForm } from "@/components/transport/setup-import-form";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { IMPORT_KINDS, setupImportTemplate, type ImportKind } from "@/lib/setup-import";
import { cn } from "@/lib/utils";
import { listSetup } from "@/server/dal/transport";
import { getSession } from "@/server/dal/session";

/** Add routes, buses or drivers from Excel or Google Sheets (saved as CSV). Owner and manager only. */
export default async function SetupImportPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const requested = (await searchParams).kind;
  const kind: ImportKind = (IMPORT_KINDS as readonly string[]).includes(requested ?? "") ? (requested as ImportKind) : "routes";
  const [t, setup, locale] = await Promise.all([getTranslations("setupImport"), listSetup(), getLocale() as Promise<Locale>]);
  const known = {
    routes: setup.routes.map((r) => ({ origin: r.origin, destination: r.destination })),
    vehicles: setup.vehicles.map((v) => ({ plate: v.plate })),
    drivers: setup.drivers.map((d) => ({ name: d.name, phone: d.phone })),
  };

  return (
    <div className="grid max-w-md min-w-0 gap-4">
      <Link href="/setup" className="text-sm text-primary underline-offset-4 hover:underline">{t("back")}</Link>
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <nav className="flex flex-wrap gap-2" aria-label={t("kind")}>
        {IMPORT_KINDS.map((k) => (
          <Link
            key={k}
            href={`/setup/import?kind=${k}`}
            aria-current={k === kind ? "page" : undefined}
            className={cn(buttonVariants({ variant: k === kind ? "default" : "outline" }), k !== kind && "bg-card")}
          >
            {t(`kind_${k}`)}
          </Link>
        ))}
      </nav>
      <p>{t(`intro_${kind}`)}</p>
      <p className="text-sm text-muted-foreground">{t("format")}</p>
      <CsvDownloadButton csv={setupImportTemplate(kind, locale)} fileName={t(`templateFile_${kind}`)} label={t("template")} />
      <SetupImportForm key={kind} kind={kind} known={known} />
    </div>
  );
}
