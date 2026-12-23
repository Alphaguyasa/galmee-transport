"use client";

import { useLocale, useTranslations } from "next-intl";
import { logout } from "@/actions/auth";
import { LogoutForm } from "@/components/galmee/logout-form";
import { getOffline } from "@/lib/offline";

/** Log out of this app; refused while anything recorded without a network still waits on this phone. */
export function LogoutButton({ variant }: { variant: "side" | "header" }) {
  const t = useTranslations("auth");
  return (
    <LogoutForm
      action={logout}
      waiting={async () => (await getOffline().queue.counts()).pending}
      label={t("logout")}
      lang={useLocale()}
      variant={variant}
    />
  );
}
