import "server-only";
import { createClient } from "@/lib/supabase/server";
import { groupTeamLinks, type TeamMember } from "@/lib/galmee/team-telegram";
import { fromRow, type NotifySettings } from "@/lib/galmee/notify-settings";
import { parseConfirmResult, parsePendingRows, type ConfirmResult, type PendingChat } from "@/lib/galmee/telegram-confirm";
import { getSession } from "./session";

export type TelegramLinkDTO = { id: string; kind: "owner" | "staff"; lang: string; createdAt: string };

export type TelegramOverviewDTO = {
  /** This person's active Telegram connections to this business (one per chat). */
  mine: TelegramLinkDTO[];
  /** Everyone else's staff and owner connections, per person; owners and managers only, null for staff. */
  team: TeamMember[] | null;
};

/** The bot's name for links on paper; null (nothing printed) when it is not known. */
export async function getBotName(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tr_bot_name" as never);
  return error || typeof data !== "string" ? null : data;
}

/** Owners and managers connect as "owner" (evening summary, /today, /owed); staff as "staff". */
export function linkKindFor(role: string): "owner" | "staff" {
  return role === "owner" || role === "manager" ? "owner" : "staff";
}

export async function getTelegramOverview(): Promise<TelegramOverviewDTO> {
  const session = await getSession();
  const supabase = await createClient();
  const canSeeAll = session.profile.role === "owner" || session.profile.role === "manager";
  const [mine, teamLinks, profiles] = await Promise.all([
    supabase
      .from("bot_links")
      .select("id, kind, lang, created_at")
      .eq("user_id", session.userId)
      .eq("active", true)
      .in("kind", ["owner", "staff"])
      .order("created_at", { ascending: false }),
    canSeeAll
      ? supabase
          .from("bot_links")
          .select("id, user_id, kind, lang, created_at")
          .eq("active", true)
          .in("kind", ["owner", "staff"])
          .neq("user_id", session.userId)
      : null,
    canSeeAll ? supabase.from("profiles").select("user_id, full_name, role, active") : null,
  ]);
  if (mine.error) throw new Error("telegram_links_failed");
  return {
    mine: mine.data.map((l) => ({ id: l.id, kind: l.kind === "owner" ? "owner" : "staff", lang: l.lang, createdAt: l.created_at })),
    team:
      teamLinks && profiles && !teamLinks.error && !profiles.error
        ? groupTeamLinks(
            teamLinks.data.map((l) => ({ id: l.id, userId: l.user_id, kind: l.kind, lang: l.lang, createdAt: l.created_at })),
            profiles.data.map((p) => ({ userId: p.user_id, name: p.full_name ?? "", role: String(p.role), active: p.active })),
            session.userId,
          )
        : null,
  };
}

export type TelegramLinkResult = { ok: true; url: string } | { ok: false; code: "too_many" | "not_ready" | "generic" };

/** A one-time link (15 minutes) that connects the caller's own Telegram to this business. */
export async function createMyTelegramLink(): Promise<TelegramLinkResult> {
  const session = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bot_create_link_code", { p_kind: linkKindFor(session.profile.role) });
  if (error) {
    if (error.message.includes("too_many_codes")) return { ok: false, code: "too_many" };
    if (error.message.includes("bot_not_configured")) return { ok: false, code: "not_ready" };
    return { ok: false, code: "generic" };
  }
  if (typeof data !== "string" || !data.startsWith("https://t.me/")) return { ok: false, code: "generic" };
  return { ok: true, url: data };
}

/** Disconnects one Telegram chat; the database allows the person themselves or an owner/manager. */
export async function revokeTelegramLink(id: string): Promise<boolean> {
  await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("bot_revoke_link", { p_link: id });
  return !error;
}

/** The business's message times (quiet hours, holidays kept); the defaults when never saved or unreadable. */
export async function getNotifySettings(): Promise<NotifySettings> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tenant_notify_settings_get");
  return fromRow(error ? null : data?.[0]);
}

/** Saves the message times; the database allows owners and managers only and checks the bounds again. */
export async function saveNotifySettings(settings: NotifySettings): Promise<boolean> {
  const session = await getSession();
  if (linkKindFor(session.profile.role) !== "owner") return false;
  const supabase = await createClient();
  const { error } = await supabase.rpc("tenant_notify_settings_set", {
    p_quiet_from: settings.quietFrom,
    p_quiet_to: settings.quietTo,
    p_observance: settings.observance,
  });
  return !error;
}

/**
 * Telegram chats that opened a link this person made (or one made for them) and wait for a yes
 * (core_bot_18). Empty while that database change is not applied, so the card stays hidden.
 */
export async function getPendingTelegramChats(): Promise<PendingChat[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bot_pending_links");
  return error ? [] : parsePendingRows(data);
}

/** Connects (accept) or refuses a waiting chat; the database checks who may answer and the 10 minutes. */
export async function decidePendingTelegramChat(id: string, accept: boolean): Promise<ConfirmResult> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bot_confirm_link", { p_id: id, p_accept: accept });
  return error ? { ok: false, reason: "generic" } : parseConfirmResult(data);
}
