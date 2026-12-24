"use client";

import { SubscriptionScreen } from "@/components/galmee/subscription-screen";
import type { PaymentArgs } from "@/lib/galmee/billing-payments";
import { GALMEE_PRICES } from "@/lib/galmee/pricing";
import { createClient } from "@/lib/supabase/client";

// Outside the component, so the screen does not load the payments again on every render.
const loadPayments = async () =>
  createClient().from("billing_payments").select("id, amount, reference, months, status, note, created_at").order("created_at", { ascending: false }).limit(50);
const submitPayment = async (args: PaymentArgs) => createClient().rpc("billing_submit_payment", args);

export function Subscription({ lang, role, payTo }: { lang: string; role: string; payTo: string | null }) {
  return <SubscriptionScreen lang={lang} role={role} payTo={payTo} prices={GALMEE_PRICES.transport} loadPayments={loadPayments} submitPayment={submitPayment} />;
}
