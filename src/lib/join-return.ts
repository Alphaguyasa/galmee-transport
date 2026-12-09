import { INVITE_CODE, normalizeCode } from "@/lib/galmee/staff";

/**
 * Where to go after signing in or up when the person came from a staff invite link.
 * Only `/join` or `/join/<code>` with a well-formed code is accepted, so the value can never
 * send anyone to another site or another page.
 */
export function joinReturnPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value === "/join") return "/join";
  const m = /^\/join\/([A-Za-z0-9-]{1,20})$/.exec(value);
  if (!m) return null;
  const code = normalizeCode(m[1]);
  return INVITE_CODE.test(code) ? `/join/${code}` : null;
}

/** `/login?next=/join/<code>` (or plain `/login` when there is no valid return path). */
export function withJoinReturn(base: "/login" | "/signup", next: unknown): string {
  const path = joinReturnPath(next);
  return path ? `${base}?next=${encodeURIComponent(path)}` : base;
}
