import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { saveCharterAction } from "@/actions/charters";
import { ActionForm } from "@/components/transport/action-form";
import { CharterFields } from "@/components/transport/charter-fields";
import { addisToday } from "@/lib/day";
import { listCharters } from "@/server/dal/charters";
import { getSession } from "@/server/dal/session";
import { listSetup } from "@/server/dal/transport";

export default async function NewCharterPage() {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const [known, setup, t] = await Promise.all([listCharters(), listSetup(), getTranslations("charters")]);
  if (known === null) notFound();
  return (
    <div className="grid gap-4 md:max-w-md">
      <Link href="/charters" className="inline-flex min-h-11 items-center justify-self-start text-sm text-primary underline underline-offset-4">
        {t("back")}
      </Link>
      <h1 className="text-2xl font-bold">{t("new")}</h1>
      <p className="text-sm text-muted-foreground">{t("newHint")}</p>
      <ActionForm action={saveCharterAction} submitLabel={t("save")}>
        <input type="hidden" name="clientRef" value={randomUUID()} />
        <CharterFields charter={null} setup={setup} today={addisToday()} />
      </ActionForm>
    </div>
  );
}
