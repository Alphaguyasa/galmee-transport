import { getLocale, getTranslations } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { BillingFrame } from "@/components/billing/billing-frame";
import { BillingBanner } from "@/components/galmee/billing-banner";
import { PhotoSync } from "@/components/photo-sync";
import { PageKeeper } from "@/components/galmee/page-keeper";
import { getSession } from "@/server/dal/session";

/** Screens needed without a network, kept on the phone even before they are opened. */
const KEEP = ["/"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ userId, profile, tenant }, tRoles, locale] = await Promise.all([getSession(), getTranslations("roles"), getLocale()]);
  const canManage = profile.role !== "staff";
  return (
    <BillingFrame tenantId={tenant.id}>
      <AppShell
        tenantName={tenant.name}
        logoUrl={tenant.logoUrl}
        userName={profile.fullName}
        roleLabel={tRoles(profile.role)}
        role={profile.role}
        canManage={canManage}
        notice={<BillingBanner lang={locale} howToPayHref={canManage ? "/subscription#pay" : undefined} />}
      >
        <PhotoSync tenantId={tenant.id} />
        <PageKeeper userId={userId} always={KEEP} />
        {children}
      </AppShell>
    </BillingFrame>
  );
}
