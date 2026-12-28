"use client";

import Link from "next/link";
import { useActionState } from "react";
import { KeptForm } from "@/components/galmee/kept-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MIN_PASSWORD, passwordWords, type PasswordState } from "@/lib/galmee/new-password";
import { steady } from "@/lib/galmee/steady";

type Action = (prev: PasswordState, form: FormData) => Promise<PasswordState>;

/** Under the login form. Apps with the language in the address pass `href`. */
export function ForgotLink({ lang, href = "/forgot" }: { lang: string; href?: string }) {
  return (
    <Link href={href} className="grid min-h-11 place-items-center text-center text-sm font-medium text-primary underline underline-offset-4">
      {passwordWords(lang).forgot}
    </Link>
  );
}

const Refused = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="text-sm text-destructive">
    {children}
  </p>
);

/** Asks for the link. The answer is the same whether the address has an account or not. */
export function ForgotForm({ lang, action, oldLink, loginHref = "/login" }: { lang: string; action: Action; oldLink: boolean; loginHref?: string }) {
  const w = passwordWords(lang);
  const [state, send, pending] = useActionState(steady(action), undefined);
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-bold text-balance">{w.forgot}</h1>
      {oldLink && !state ? <Refused>{w.oldLink}</Refused> : <p className="text-sm text-muted-foreground">{w.intro}</p>}
      <KeptForm action={send} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="email">{EMAIL[lang] ?? EMAIL.en}</Label>
          <Input id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required />
        </div>
        {state?.error ? <Refused>{w[state.error]}</Refused> : null}
        {state?.done ? (
          <div role="status" className="grid gap-2 rounded-md bg-accent p-3 text-sm">
            <p className="font-medium">{w.sent}</p>
            <p>{w.noMail}</p>
          </div>
        ) : null}
        <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
          {w.send}
        </Button>
      </KeptForm>
      <Link href={loginHref} className="grid min-h-11 place-items-center text-sm text-muted-foreground underline underline-offset-4">
        {w.back}
      </Link>
    </div>
  );
}
const EMAIL: Record<string, string> = { am: "ኢሜይል", om: "Imeelii", en: "Email" };

export function NewPasswordForm({ lang, action, forgotHref = "/forgot" }: { lang: string; action: Action; forgotHref?: string }) {
  const w = passwordWords(lang);
  const [state, save, pending] = useActionState(steady(action), undefined);
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-bold text-balance">{w.choose}</h1>
      <KeptForm action={save} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="password">{w.password}</Label>
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} aria-describedby="password-hint" required />
          <p id="password-hint" className="text-sm text-muted-foreground">
            {w.short}
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="again">{w.again}</Label>
          <Input id="again" name="again" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
        </div>
        <p className="text-sm text-muted-foreground">{w.others}</p>
        {state?.error ? <Refused>{w[state.error]}</Refused> : null}
        {state?.error === "link" ? <ForgotLink lang={lang} href={forgotHref} /> : null}
        <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
          {w.save}
        </Button>
      </KeptForm>
    </div>
  );
}
