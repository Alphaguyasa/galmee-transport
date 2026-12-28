import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { login } from "@/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { ForgotLink } from "@/components/galmee/password-forms";
import { joinReturnPath, withJoinReturn } from "@/lib/join-return";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = joinReturnPath((await searchParams).next);
  const [t, lang] = await Promise.all([getTranslations("auth"), getLocale()]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-xl font-bold text-balance">{t("loginTitle")}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <AuthForm
          hidden={next ? { next } : undefined}
          namespace="auth"
          action={login}
          submitLabel={t("login")}
          fields={[
            { name: "email", label: t("email"), type: "email", autoComplete: "email", inputMode: "email" },
            { name: "password", label: t("password"), type: "password", autoComplete: "current-password" },
          ]}
        />
        <ForgotLink lang={lang} />
        <p className="text-center text-sm text-muted-foreground">
          {t("noAccount")}{" "}
          <Link href={withJoinReturn("/signup", next)} className="font-medium text-primary underline-offset-4 hover:underline">
            {t("signup")}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
