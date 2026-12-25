// A Telegram chat that opened an owner/staff link waits here until the person confirms it in the app.
// Only a confirmed chat gets the business's figures: a link that reached someone else shows a name the
// owner does not know, and they refuse it.

export type PendingChat = {
  id: string;
  kind: "owner" | "staff";
  /** What Telegram calls the chat ("Abebe K. (@abebe)"); null when Telegram sent no name. */
  chatName: string | null;
  requestedAt: string;
  expiresAt: string;
};

export type ConfirmResult =
  | { ok: true; decision: "accepted" | "refused" }
  | { ok: false; reason: "not_found" | "expired" | "decided" | "inactive" | "generic" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Rows from `bot_pending_links()`; anything malformed is dropped rather than shown. */
export function parsePendingRows(rows: unknown): PendingChat[] {
  if (!Array.isArray(rows)) return [];
  const out: PendingChat[] = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const { id, kind, chat_name, requested_at, expires_at } = r as Record<string, unknown>;
    if (typeof id !== "string" || !UUID.test(id)) continue;
    if (kind !== "owner" && kind !== "staff") continue;
    if (typeof requested_at !== "string" || typeof expires_at !== "string") continue;
    if (Number.isNaN(Date.parse(requested_at)) || Number.isNaN(Date.parse(expires_at))) continue;
    const name = typeof chat_name === "string" ? chat_name.trim().slice(0, 64) : "";
    out.push({ id, kind, chatName: name || null, requestedAt: requested_at, expiresAt: expires_at });
  }
  return out;
}

/** Whole minutes left to confirm, rounded up; 0 once the time is over. */
export function minutesLeft(expiresAt: string, now: Date = new Date()): number {
  const ms = Date.parse(expiresAt) - now.getTime();
  return Number.isNaN(ms) || ms <= 0 ? 0 : Math.ceil(ms / 60_000);
}

/** `bot_confirm_link`'s jsonb answer, read defensively. */
export function parseConfirmResult(data: unknown): ConfirmResult {
  if (!data || typeof data !== "object") return { ok: false, reason: "generic" };
  const d = data as Record<string, unknown>;
  if (d.ok === true && (d.decision === "accepted" || d.decision === "refused")) return { ok: true, decision: d.decision };
  const reason = d.reason;
  if (reason === "not_found" || reason === "expired" || reason === "decided" || reason === "inactive") {
    return { ok: false, reason };
  }
  return { ok: false, reason: "generic" };
}

export type TelegramConfirmStrings = {
  title: string;
  hint: string;
  wants: (name: string, kind: PendingChat["kind"]) => string;
  noName: string;
  minutes: (n: number) => string;
  yes: string;
  no: string;
  accepted: string;
  refused: string;
  reasons: Record<Exclude<ConfirmResult, { ok: true }>["reason"], string>;
  checkAgain: string;
};

const EN: TelegramConfirmStrings = {
  title: "Confirm your Telegram chat",
  hint: "Confirm only a chat you know is yours. If you did not just open a Galmee link in Telegram, refuse it.",
  wants: (name, kind) => `${name} wants to connect as ${kind === "owner" ? "owner" : "staff"}.`,
  noName: "A Telegram chat with no name",
  minutes: (n) => (n === 1 ? "1 minute left" : `${n} minutes left`),
  yes: "Yes, this is my chat",
  no: "No, refuse",
  accepted: "Connected. The bot has a message waiting in that chat.",
  refused: "Refused. That chat is not connected.",
  reasons: {
    not_found: "This request is not there any more. Refresh the page.",
    expired: "Too late: the 10 minutes are over. Make a new link.",
    decided: "This request was already answered.",
    inactive: "This person is no longer active here, so the chat was not connected.",
    generic: "Could not save. Try again.",
  },
  checkAgain: "Check again",
};

const AM: TelegramConfirmStrings = {
  title: "የቴሌግራም ውይይትዎን ያረጋግጡ",
  hint: "የእርስዎ መሆኑን የሚያውቁትን ውይይት ብቻ ያረጋግጡ። አሁን በቴሌግራም የገልሜ ማገናኛ ካልከፈቱ ውድቅ ያድርጉት።",
  wants: (name, kind) => `${name} እንደ ${kind === "owner" ? "ባለቤት" : "ሰራተኛ"} መገናኘት ይፈልጋል።`,
  noName: "ስም የሌለው የቴሌግራም ውይይት",
  minutes: (n) => `${n} ደቂቃ ቀርቷል`,
  yes: "አዎ፣ የእኔ ውይይት ነው",
  no: "አይ፣ ውድቅ አድርግ",
  accepted: "ተገናኝቷል። ቦቱ በዚያ ውይይት መልዕክት ልኳል።",
  refused: "ውድቅ ተደርጓል። ያ ውይይት አልተገናኘም።",
  reasons: {
    not_found: "ይህ ጥያቄ ከእንግዲህ የለም። ገጹን ያድሱ።",
    expired: "ዘግይቷል፤ 10 ደቂቃው አልፏል። አዲስ ማገናኛ ይስሩ።",
    decided: "ይህ ጥያቄ ቀድሞ መልስ አግኝቷል።",
    inactive: "ይህ ሰው እዚህ ንቁ ስላልሆነ ውይይቱ አልተገናኘም።",
    generic: "ማስቀመጥ አልተቻለም። እንደገና ይሞክሩ።",
  },
  checkAgain: "እንደገና ይመልከቱ",
};

const OM: TelegramConfirmStrings = {
  title: "Chaatii Telegram kee mirkaneessi",
  hint: "Chaatii kan kee ta'uu beektu qofa mirkaneessi. Amma Telegram keessatti linkii Galmee yoo hin banne, didi.",
  wants: (name, kind) => `${name} akka ${kind === "owner" ? "abbaa qabeenyaa" : "hojjetaa"}tti walqabachuu barbaada.`,
  noName: "Chaatii Telegram maqaa hin qabne",
  minutes: (n) => `daqiiqaan ${n} hafe`,
  yes: "Eeyyee, chaatii kooti",
  no: "Lakki, didi",
  accepted: "Walqabateera. Botiin chaatii sanatti ergaa ergeera.",
  refused: "Didameera. Chaatiin sun hin walqabanne.",
  reasons: {
    not_found: "Gaaffiin kun amma hin jiru. Fuula haaromsi.",
    expired: "Yeroon darbeera: daqiiqaan 10 xumurameera. Linkii haaraa hojjedhu.",
    decided: "Gaaffiin kun duraan deebii argateera.",
    inactive: "Namni kun asitti hin hojjetu, kanaaf chaatiin hin walqabanne.",
    generic: "Olkaa'uun hin danda'amne. Irra deebi'ii yaali.",
  },
  checkAgain: "Irra deebi'ii ilaali",
};

export function telegramConfirmStrings(lang: string): TelegramConfirmStrings {
  return lang === "am" ? AM : lang === "om" ? OM : EN;
}
