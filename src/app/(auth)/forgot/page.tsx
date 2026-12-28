import { getLocale } from "next-intl/server";
import { requestReset } from "@/actions/password";
import { ForgotForm } from "@/components/galmee/password-forms";
import { Card, CardContent } from "@/components/ui/card";

export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ link?: string | string[] }> }) {
  const [{ link }, lang] = await Promise.all([searchParams, getLocale()]);
  return (
    <Card>
      <CardContent>
        <ForgotForm lang={lang} action={requestReset} oldLink={link === "old"} />
      </CardContent>
    </Card>
  );
}
