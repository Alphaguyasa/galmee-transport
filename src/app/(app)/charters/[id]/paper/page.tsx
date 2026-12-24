import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ReceiptPreview } from "@/components/galmee/receipt-preview";
import { PaperLang } from "@/components/transport/paper-lang";
import { PrintButton } from "@/components/transport/print-button";
import { addisTime, addisToday } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { saidTime } from "@/lib/galmee/phone-messages";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { getCharter } from "@/server/dal/charters";
import { getSession } from "@/server/dal/session";

/** The hire on 80 mm paper, for both sides to sign: a quote before it is agreed, the agreement after. */
export default async function CharterPaperPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const { profile, tenant } = await getSession();
  if (profile.role === "staff") redirect("/");
  const locale = await getPaperLocale();
  const [found, t, tStatus, tScreen] = await Promise.all([getCharter(id), getTranslations({ locale, namespace: "charters" }), getTranslations({ locale, namespace: "charterStatus" }), getTranslations("charters")]);
  if (!found) notFound();
  const c = found.charter;
  const birr = (n: number) => formatBirr(n, locale);
  const when = (at: string) => `${formatEthiopianDate(addisDay(new Date(at)), locale, { withEra: false })}, ${saidTime(addisTime(at), locale)}`;
  const line = (name: string) => ({ name, qty: "", amount: "" });
  return (
    <div className="grid max-w-md gap-4">
      <PaperLang lang={locale} />
      <ReceiptPreview
        className="mx-0"
        paper={80}
        tenantName={tenant.name}
        title={`${t("paperTitle", { no: c.number })} (${tStatus(c.status)})`}
        dateLabel={formatEthiopianDate(addisToday(), locale)}
        details={[`${t("name")}: ${c.name}`, `${t("phone")}: ${c.phone}`]}
        lines={[
          line(`${c.pickup} → ${c.destination}`),
          line(`${t("from")}: ${when(c.startsAt)}`),
          line(`${t("until")}: ${when(c.endsAt)}`),
          ...(c.vehicle ? [line(`${t("bus")}: ${c.vehicle}`)] : []),
          ...(c.driver ? [line(`${t("driver")}: ${c.driver}`)] : []),
          ...(c.note ? [line(c.note)] : []),
        ]}
        totals={[
          { label: t("price"), amount: birr(c.price) },
          { label: t("paid"), amount: birr(c.paid) },
          { label: t("balance"), amount: birr(c.balance) },
        ]}
        extra={
          <div className="mt-6 grid gap-8">
            <p className="border-t border-black pt-1">{t("signCustomer")}</p>
            <p className="border-t border-black pt-1">{t("signCompany")}</p>
          </div>
        }
      />
      <PrintButton label={tScreen("print")} />
      <Link href={`/charters/${c.id}`} className="flex h-12 items-center justify-center text-sm text-primary print:hidden">
        {tScreen("backToCharter")}
      </Link>
    </div>
  );
}
