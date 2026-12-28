import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { choosePassword } from "@/actions/password";
import { NewPasswordForm } from "@/components/galmee/password-forms";
import { Card, CardContent } from "@/components/ui/card";
import { mayChoosePassword } from "@/server/dal/new-password";

export default async function NewPasswordPage() {
  if (!(await mayChoosePassword())) redirect("/forgot?link=old");
  const lang = await getLocale();
  return (
    <Card>
      <CardContent>
        <NewPasswordForm lang={lang} action={choosePassword} />
      </CardContent>
    </Card>
  );
}
