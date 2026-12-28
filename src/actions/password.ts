"use server";

import { redirect } from "next/navigation";
import type { PasswordState } from "@/lib/galmee/new-password";
import { saveNewPassword, sendResetLink } from "@/server/dal/new-password";
import { credentialsSchema } from "@/server/validation";

export async function requestReset(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const email = credentialsSchema.shape.email.safeParse(form.get("email"));
  return email.success ? sendResetLink(email.data) : { error: "email" };
}

export async function choosePassword(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const problem = await saveNewPassword(form.get("password"), form.get("again"));
  if (problem) return problem;
  redirect("/");
}
