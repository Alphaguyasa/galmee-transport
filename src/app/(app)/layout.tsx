import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { PhotoSync } from "@/components/photo-sync";
import { PageKeeper } from "@/components/galmee/page-keeper";
import { getSession } from "@/server/dal/session";

/** Screens needed without a network, kept on the phone even before they are opened. */
const KEEP = ["/"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ userId, profile, tenant }, tRoles] = await Promise.all([getSession(), getTranslations("roles")]);
  return (
    <AppShell
      tenantName={tenant.name}
      logoUrl={tenant.logoUrl}
      userName={profile.fullName}
      roleLabel={tRoles(profile.role)}
      role={profile.role}
      canManage={profile.role !== "staff"}
    >
      <PhotoSync tenantId={tenant.id} />
      <PageKeeper userId={userId} always={KEEP} />
      {children}
    </AppShell>
  );
}
