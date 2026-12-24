import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { ProformaMaker } from "@/components/galmee/proforma-maker";
import type { Locale } from "@/i18n/config";
import { addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay, isoToEth } from "@/lib/galmee/eth-calendar";
import { saidTime } from "@/lib/galmee/phone-messages";
import { newProforma, proformaNumber, proformaStrings } from "@/lib/galmee/proforma";
import { getPaperLocale } from "@/lib/paper-locale";
import { getCharter } from "@/server/dal/charters";
import { getSession } from "@/server/dal/session";
import { listSetup } from "@/server/dal/transport";

/** The written offer a school, an office or an NGO needs before it pays for a bus: from a hire, or empty. */
export default async function CharterProformaPage({ searchParams }: { searchParams: Promise<{ charter?: string }> }) {
  const { charter: asked } = await searchParams;
  if (asked !== undefined && !z.string().uuid().safeParse(asked).success) notFound();
  const { profile, tenant, userId } = await getSession();
  if (profile.role === "staff") redirect("/");
  const [locale, paper] = await Promise.all([getLocale() as Promise<Locale>, getPaperLocale()]);
  const [found, { routes }, t, tp] = await Promise.all([asked ? getCharter(asked) : null, listSetup(), getTranslations("charters"), getTranslations({ locale: paper, namespace: "charters" })]);
  if (asked && !found) notFound();
  const c = found?.charter;
  const today = addisToday();
  const s = proformaStrings(locale);
  const when = (at: string) => `${formatEthiopianDate(addisDay(new Date(at)), paper, { withEra: false })}, ${saidTime(addisTime(at), paper)}`;
  const start = newProforma({
    source: c ? `charter:${c.id}` : "",
    number: proformaNumber(isoToEth(today), 1),
    customer: c?.name,
    lang: paper,
    about: c ? `${tp("from")}: ${when(c.startsAt)}. ${tp("until")}: ${when(c.endsAt)}` : "",
    lines: c ? [{ name: `${tp("proformaLine", { from: c.pickup, to: c.destination })}${c.vehicle ? ` (${c.vehicle})` : ""}`, qty: "1", price: String(c.price) }] : undefined,
    note: c?.note ?? undefined,
  });

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5 print:max-w-none">
      <div className="grid gap-1 print:hidden">
        <Link href={c ? `/charters/${c.id}` : "/charters"} className="inline-flex min-h-11 items-center justify-self-start text-sm text-primary underline underline-offset-4">
          {c ? t("backToCharter") : t("back")}
        </Link>
        <h1 className="text-2xl font-bold">{s.title}</h1>
        <p className="text-muted-foreground">{s.intro}</p>
      </div>
      <ProformaMaker
        lang={locale}
        scope={`transport:${tenant.id}:${userId}`}
        today={today}
        business={{ name: tenant.name, logoUrl: tenant.logoUrl }}
        start={start}
        prices={routes.filter((r) => r.active).map((r) => ({ name: tp("proformaSeat", { from: r.origin, to: r.destination }), price: r.fare }))}
      />
    </div>
  );
}
