import "server-only";
import { cookies, headers } from "next/headers";
import { passwordProblem, RESET_COOKIE, RESET_MINUTES, resetAnswer, saveProblem, type PasswordState } from "@/lib/galmee/new-password";
import { createClient } from "@/lib/supabase/server";

/** Sends the link for a new password. Whether the address has an account is never told, only noted when the email failed. */
export async function sendResetLink(email: string): Promise<PasswordState> {
  const host = (await headers()).get("host") ?? "";
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}/auth/reset` });
  if (error) console.error("reset link not sent", error.status, error.code);
  const answer = resetAnswer(error);
  return answer === "sent" ? { done: true } : { error: answer };
}

/** The link in the email: works once, and only in the browser that asked for it. Logs the person in and lets them choose a password. */
export async function openResetLink(code: string | null): Promise<boolean> {
  if (!code) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return false;
  const https = !/^(localhost|127\.)/.test((await headers()).get("host") ?? "");
  (await cookies()).set(RESET_COOKIE, data.user.id, { httpOnly: true, sameSite: "lax", secure: https, path: "/", maxAge: RESET_MINUTES * 60 });
  return true;
}

/** The person logged in here came through the link in the email, and not long ago. */
export async function mayChoosePassword(): Promise<boolean> {
  const marked = (await cookies()).get(RESET_COOKIE)?.value;
  if (!marked) return false;
  const supabase = await createClient();
  // read-ok: without a valid login there is nobody to choose a password for, whatever the reason.
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub === marked;
}

/** Saves the new password and logs this account out everywhere else. Null when saved. */
export async function saveNewPassword(password: unknown, again: unknown): Promise<PasswordState | null> {
  const problem = passwordProblem(password, again);
  if (problem) return { error: problem };
  if (!(await mayChoosePassword())) return { error: "link" };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: password as string });
  const failed = saveProblem(error);
  if (failed) return { error: failed };
  const { error: still } = await supabase.auth.signOut({ scope: "others" });
  if (still) console.error("other logins not signed out", still.status, still.code);
  (await cookies()).delete(RESET_COOKIE);
  return null;
}
