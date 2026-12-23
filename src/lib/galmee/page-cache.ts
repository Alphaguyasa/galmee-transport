/**
 * Pages kept on the phone for use without a network (the copies themselves are made by public/sw.js).
 *
 * The service worker sees a page only when the browser loads it whole. Moving around by tapping links loads data,
 * not pages, so without help only the first screen of the day would open in airplane mode. While online the app
 * therefore names each screen it shows ("keep"), and the worker fetches and keeps it with the scripts it needs.
 *
 * Those copies hold customers, debts and takings. They are removed on log out, and when another person's login is
 * found on the same phone, so the next user never opens the last one's screens, not even in airplane mode.
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged.
 */
export const PAGE_CACHE_PREFIX = "galmee-pages-";

/** A screen shown again within this time is not fetched again (mobile data costs money). */
export const KEEP_AGAIN_MS = 10 * 60_000;

/** Whose pages are on this phone (a user id; nothing else is stored under it). */
export const OWNER_KEY = "galmee-pages-of";

type Messenger = { postMessage(message: unknown): void };

function worker(): Messenger | null {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker.controller;
}

/** Screens only: files, server routes and the pages of a logged-out visitor are never kept. */
export function isKeepable(address: string, withQuery: readonly string[] = []): boolean {
  const [path, query] = address.split("?", 2);
  // "/attendance?class=7" is a screen of its own only where the app says so; elsewhere a query is a filter or a one-time note.
  if (query !== undefined && (!withQuery.includes(path) || !/^[\w=&.-]+$/.test(query))) return false;
  if (!/^\/(?!\/)[^?#\\]*$/.test(path)) return false;
  if (/^\/(api|_next|login|signup|onboarding|join|offline)(\/|$)/.test(path)) return false;
  return !/\.[a-z0-9]{2,5}$/i.test(path);
}

// "/visits/7/certificate" is under "/visits/*/certificate"; "/visits/7" is not.
export function isUnder(path: string, pattern: string): boolean {
  const parts = path.split("/");
  return pattern.split("/").every((want, i) => parts[i] !== undefined && (want === "*" ? parts[i] !== "" : parts[i] === want));
}

export type KeeperOptions = {
  /** Main screens to keep even if they were not opened yet, e.g. ["/", "/sell"]. */
  always: readonly string[];
  // Screens never fetched a second time because opening them is recorded (a patient's card), with everything under
  // them. A star stands for one part of the path: "/patients/*", "/visits/*/certificate".
  skip?: readonly string[];
  /** Screens where the ?query picks another record ("/attendance?class=7"): each is kept under its whole address. */
  withQuery?: readonly string[];
  /** For an app whose offline screen must be fresher than the usual ten minutes. */
  againMs?: number;
  target?: () => Messenger | null;
  now?: () => number;
  isOnline?: () => boolean;
  /** The phone asks apps to use less data: only the main screens are kept. */
  savesData?: () => boolean;
};

/** Decides which screens the worker should fetch now. One keeper per tab. */
export function createPageKeeper({
  always,
  skip = [],
  withQuery = [],
  againMs = KEEP_AGAIN_MS,
  target = worker,
  now = Date.now,
  isOnline = () => navigator.onLine,
  savesData = () => Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData),
}: KeeperOptions) {
  const keptAt = new Map<string, number>();
  return {
    /** Call when a screen is shown, when the network returns and when the worker takes over. Returns the paths asked for. */
    keep(current: string): string[] {
      const to = target();
      if (!to || !isOnline()) return [];
      const wanted = savesData() ? always : [current, ...always];
      const paths = [...new Set(wanted)].filter((p) => {
        const last = keptAt.get(p);
        return isKeepable(p, withQuery) && !skip.some((s) => isUnder(p, s)) && (last === undefined || now() - last >= againMs);
      });
      if (paths.length === 0) return [];
      to.postMessage({ type: "keep-pages", paths });
      for (const p of paths) keptAt.set(p, now());
      return paths;
    },
  };
}

type PageStore = Pick<CacheStorage, "keys" | "delete">;

/** Removes every kept page. The worker is told first, so a page still on its way is not kept afterwards. */
export async function forgetPages(
  store: PageStore | null = typeof caches === "undefined" ? null : caches,
  target: Messenger | null = worker(),
): Promise<void> {
  target?.postMessage({ type: "forget-pages" });
  if (!store) return;
  const names = await store.keys();
  await Promise.all(names.filter((n) => n.startsWith(PAGE_CACHE_PREFIX)).map((n) => store.delete(n)));
}

/** Notes whose pages these are; true when somebody else's were there before and must be removed. */
export function claimPages(userId: string, storage: Pick<Storage, "getItem" | "setItem">): boolean {
  try {
    const before = storage.getItem(OWNER_KEY);
    if (before === userId) return false;
    storage.setItem(OWNER_KEY, userId);
    return before !== null;
  } catch {
    return false; // storage switched off in this browser
  }
}

export type LogoutBlock = "waiting" | "offline" | null;

/**
 * Entries waiting on this phone belong to the person who made them: sent later they would carry the next person's
 * name. And without a network the session cannot be ended, so the pages are not thrown away for nothing.
 */
export function logoutBlock(waiting: number, online: boolean): LogoutBlock {
  if (waiting > 0) return "waiting";
  return online ? null : "offline";
}

const STRINGS = {
  en: {
    waiting: (n: number) =>
      `${n} ${n === 1 ? "record is" : "records are"} still waiting to be sent from this phone. Connect to the internet, wait until the waiting count is gone, then log out.`,
    offline: "Connect to the internet to log out.",
  },
  am: {
    waiting: (n: number) => `${n} መዝገብ ከዚህ ስልክ ገና አልተላከም። ከኢንተርኔት ጋር ይገናኙ፣ የሚጠብቀው ቁጥር እስኪጠፋ ይጠብቁ፣ ከዚያ ይውጡ።`,
    offline: "ለመውጣት ከኢንተርኔት ጋር ይገናኙ።",
  },
  om: {
    waiting: (n: number) =>
      `Galmeen ${n} bilbila kana irraa hanga ammaa hin ergamne. Interneetii waliin wal qunnamsiisaa, hanga lakkoofsi eegu badutti eegaa, achiis ba'aa.`,
    offline: "Ba'uuf interneetii waliin wal qunnamsiisaa.",
  },
};

export function logoutText(block: Exclude<LogoutBlock, null>, waiting: number, lang: string): string {
  const s = STRINGS[lang === "am" || lang === "om" ? lang : "en"];
  return block === "waiting" ? s.waiting(waiting) : s.offline;
}
