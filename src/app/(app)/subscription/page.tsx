import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { Subscription } from "@/components/billing/subscription";
import { subscriptionStrings } from "@/lib/galmee/billing-payments";
import { getSession } from "@/server/dal/session";

/** The business's own subscription to Galmee: state, price, how to pay and the payments sent. Owner and manager. */
export default async function SubscriptionPage() {
  const [{ profile }, lang] = await Promise.all([getSession(), getLocale()]);
  if (profile.role !== "owner" && profile.role !== "manager") redirect("/");
  // The name and number subscriptions are paid to; until it is set, the screen shows no payment steps.
  const payTo = process.env.GALMEE_PAY_TO?.trim() || null;
  return (
    <div className="grid max-w-md gap-5">
      <h1 className="text-[1.5625rem] leading-tight font-bold">{subscriptionStrings(lang).title}</h1>
      <Subscription lang={lang} role={profile.role} payTo={payTo} />
    </div>
  );
}
