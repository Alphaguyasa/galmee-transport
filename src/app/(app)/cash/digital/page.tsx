import Link from "next/link";
import { redirect } from "next/navigation";
import { Smartphone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/galmee/empty-state";
import { DayNav } from "@/components/transport/day-nav";
import { PaymentCheck } from "@/components/transport/payment-check";
import { addisTime, addisToday } from "@/lib/day";
import { digitalPayments } from "@/lib/day-sales";
import { listCharterPayments, listDaySales, type DaySaleDTO } from "@/server/dal/day-sales";
import { getSession } from "@/server/dal/session";
import { daySchema } from "@/server/validation";

/**
 * Owner and manager: sales recorded as paid by Telebirr, CBE Birr or bank, to compare with the messages of the company's
 * own account. The cash count never sees this money, so a cash sale written down as Telebirr would show up nowhere else.
 */
export default async function DigitalPaymentsPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { profile, tenant } = await getSession();
  if (profile.role === "staff") redirect("/");
  const today = addisToday();
  const asked = daySchema.safeParse((await searchParams).day).data;
  const day = asked && asked <= today ? asked : today;
  const [t, tMethods, tTicket, tParcels, tStandby, tMine, tCharters, sales, hires] = await Promise.all([
    getTranslations("payments"), getTranslations("methods"), getTranslations("ticket"), getTranslations("parcels"), getTranslations("standby"), getTranslations("myDay"), getTranslations("charters"), listDaySales(day), listCharterPayments(day),
  ]);
  const label = {
    ticket: (no: number) => tTicket("seat", { seat: no }), parcel: (no: number) => tParcels("waybill", { no }),
    standby: (no: number) => tStandby("place", { number: no }), charter: (no: number) => tCharters("paperTitle", { no }),
  };
  const what = (s: DaySaleDTO) =>
    [
      label[s.kind](s.no),
      s.route, s.departsAt ? tTicket("departs", { time: addisTime(s.departsAt) }) : null, s.onboard ? tMine("onBus") : null,
    ].filter(Boolean).join(" · ");
  const groups = digitalPayments([...sales, ...hires]).map((g) => ({
    method: g.method, label: tMethods(g.method), total: g.total,
    lines: g.lines.map((s) => ({ id: s.id, amount: s.amount, time: addisTime(s.at), what: what(s), who: [s.who, s.phone].filter(Boolean).join(" · "), seller: s.seller })),
  }));

  return (
    <div className="grid max-w-3xl gap-4">
      <Link href={`/cash?day=${day}`} className="text-sm text-primary underline-offset-4 hover:underline">{t("back")}</Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <DayNav path="/cash/digital" day={day} maxToday />
      {groups.length === 0 ? <EmptyState icon={Smartphone} message={t("empty")} /> : <PaymentCheck tenant={tenant.id} day={day} groups={groups} />}
      {groups.length > 0 ? <p className="text-sm text-muted-foreground">{t("ticksHint")}</p> : null}
    </div>
  );
}
