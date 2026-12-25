/** "later": the password was not even looked at (too many tries from one place, or the login service does not answer). */
export type SignInResult = "ok" | "wrong" | "unconfirmed" | "later";

/** What an answer of the login service means. "Wrong password" is only said when that is what it was. */
export function signInResult(error: { status?: number; code?: string } | null): SignInResult {
  if (!error) return "ok";
  if (error.code === "email_not_confirmed") return "unconfirmed";
  const status = error.status ?? 0;
  return status === 429 || status < 400 || status >= 500 ? "later" : "wrong";
}
