import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { z } from "zod";
import { CostSection } from "@/components/transport/cost-section";
import { addisTime } from "@/lib/day";
import { listTripCosts } from "@/server/dal/costs";
import { getSession } from "@/server/dal/session";
import { getDeparture } from "@/server/dal/transport";

/** What was paid in cash for this trip, so the settlement slip and the cash count ask for the right amount. */
export default async function TripCostsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [found, costs, t, { profile }] = await Promise.all([getDeparture(id), listTripCosts(id), getTranslations("costs"), getSession()]);
  if (!found || costs === null) notFound();
  const d = found.departure;
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4">
      <div className="grid gap-1">
        <Link href={`/departures/${id}`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary">
          <ChevronLeft className="size-4 shrink-0" aria-hidden />
          <span className="num">{d.origin} → {d.destination}, {addisTime(d.departsAt)}</span>
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <CostSection costs={costs} departure={d.status === "cancelled" ? undefined : id} canManage={profile.role !== "staff"} />
    </div>
  );
}
