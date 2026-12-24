import Link from "next/link";
import { redirect } from "next/navigation";
import { BusFront, CirclePlus, FileText } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { CharterBadge } from "@/components/transport/charter-badge";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { sortCharters } from "@/lib/charters";
import { addisTime } from "@/lib/day";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { proformaStrings } from "@/lib/galmee/proforma";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listCharters, type CharterDTO } from "@/server/dal/charters";
import { getSession } from "@/server/dal/session";

/** Whole buses hired out: the coming trips first, then those not paid in full, then the past. */
export default async function ChartersPage() {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const [charters, t, locale] = await Promise.all([listCharters(), getTranslations("charters"), getLocale() as Promise<Locale>]);
  const { ahead, unpaid, past } = sortCharters(charters);
  const row = (c: CharterDTO) => (
    <ListRow
      key={c.id}
      href={`/charters/${c.id}`}
      title={c.name}
      sub={
        <>
          <span className="num">
            {formatEthiopianDate(addisDay(new Date(c.startsAt)), locale, { withEra: false })}, {addisTime(c.startsAt)}
          </span>
          <span className="break-words">
            {c.pickup} → {c.destination}
            {c.vehicle ? ` · ${c.vehicle}` : ""}
          </span>
        </>
      }
      right={
        <>
          <CharterBadge status={c.status} />
          <span className="num font-semibold">{formatBirr(c.price, locale)}</span>
          {c.balance > 0 && c.status !== "quote" && c.status !== "cancelled" ? <span className="num text-sm text-urgent">{t("owes", { amount: formatBirr(c.balance, locale) })}</span> : null}
        </>
      }
    />
  );
  const lists = [
    { key: "ahead", list: ahead },
    { key: "unpaid", list: unpaid },
    { key: "past", list: past.slice(0, 50) },
  ] as const;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <Link href="/charters/new" className={cn(buttonVariants({ size: "lg" }))}>
          <CirclePlus aria-hidden />
          {t("new")}
        </Link>
      </div>
      <Link href="/charters/proforma" prefetch={false} className="inline-flex min-h-11 items-center gap-2 justify-self-start text-primary underline underline-offset-4">
        <FileText className="size-4" aria-hidden />
        {proformaStrings(locale).title}
      </Link>
      {charters.length === 0 ? <EmptyState icon={BusFront} message={t("empty")} /> : null}
      {lists.map(({ key, list }) =>
        list.length > 0 ? (
          <section key={key} aria-labelledby={`list-${key}`} className="grid gap-2 md:max-w-2xl">
            <h2 id={`list-${key}`} className="text-xl font-bold">{t(key, { count: list.length })}</h2>
            <ListSheet>{list.map(row)}</ListSheet>
          </section>
        ) : null,
      )}
    </div>
  );
}
