/* Galmee Transport service worker: opens the app without a network.
 * - Static build assets: cache first (file names are content-hashed).
 * - Pages: network first, then the kept copy, then /offline.
 * - "keep-pages" message: the app names the screens a person opens (src/lib/galmee/page-cache.ts); each is fetched and
 *   kept with its scripts, because moving around by tapping links never loads a whole page.
 * - "forget-pages" message (log out, another person's login): every kept page is removed.
 * - Supabase/API calls are never cached here; offline writes go through the offline queue.
 * Only the header, PRECACHE_PAGES, FOLLOW and EXACT differ between the Galmee apps.
 */
/** Pages that must open without a network from the first visit on; the first one is the "no internet" page. */
const PRECACHE_PAGES = ["/offline"];
/** Kept screens whose listed records are kept too: { "/": { under: "/jobs/", limit: 12 } }; `also` adds pages under each. */
const FOLLOW = { "/": { under: "/departures/", limit: 12 } };
/** Screens where the ?query picks another record, so a copy without it must not be shown in its place. */
const EXACT = [];

const VERSION = "v2";
const SHELL_CACHE = `galmee-shell-${VERSION}`;
const PAGE_CACHE = `galmee-pages-${VERSION}`;
const PRECACHE = [...PRECACHE_PAGES, "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
/** Oldest kept screens make room for new ones. */
const MAX_PAGES = 80;
/** A record page that was only listed, not opened, is fetched again after an hour at the earliest. */
const FOLLOW_AGAIN_MS = 60 * 60 * 1000;
/** A build file no kept screen points at goes after a week; asked for again, it is simply fetched again. */
const ASSET_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const SWEEP_AGAIN_MS = 24 * 60 * 60 * 1000;
const SWEPT = "/__swept";
const ASSET_RE = /\/_next\/static\/[^"'()\s?#\\]+/g;

/** Raised on every "forget": a page fetched before it must not be stored after it. */
let epoch = 0;
let forgetting = Promise.resolve();

/** The build files a page points at, so its kept copy also works and does not only show. */
async function cacheAssets(html) {
  const shell = await caches.open(SHELL_CACHE);
  await Promise.all(
    [...new Set(html.match(ASSET_RE) || [])].map(async (path) => {
      if (await shell.match(path)) return;
      const res = await fetch(path);
      if (res.ok) await shell.put(path, res);
    }),
  );
}

/**
 * Every new version of the app has new build files. Left on the phone for good they fill it, and a full phone throws
 * away everything of the app at once, also what was not sent yet. Once a day the ones nobody needs are removed.
 */
async function dropOldAssets() {
  const shell = await caches.open(SHELL_CACHE);
  const swept = await shell.match(SWEPT);
  if (swept && Date.now() - Number(await swept.text()) < SWEEP_AGAIN_MS) return;
  await shell.put(SWEPT, new Response(String(Date.now())));
  const needed = new Set();
  const note = async (res) => {
    for (const path of (res ? await res.text() : "").match(ASSET_RE) || []) needed.add(path);
  };
  for (const page of PRECACHE_PAGES) await note(await shell.match(page));
  const pages = await caches.open(PAGE_CACHE);
  for (const key of await pages.keys()) await note(await pages.match(key, { ignoreVary: true }));
  for (const key of await shell.keys()) {
    const path = new URL(key.url).pathname;
    if (!/^\/_next\/static\/.*\.(js|css)$/.test(path) || needed.has(path)) continue;
    const at = Date.parse((await shell.match(key)).headers.get("date") || "");
    if (Date.now() - at < ASSET_KEEP_MS) continue;
    await shell.delete(key);
  }
}

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  await cache.addAll(PRECACHE);
  for (const page of PRECACHE_PAGES) {
    const res = await cache.match(page);
    // Best effort: a missing build file must not stop the worker from installing.
    if (res) await cacheAssets(await res.clone().text()).catch(() => undefined);
  }
}

async function storePage(key, res, startedAt) {
  if (startedAt !== epoch) return;
  await forgetting;
  const cache = await caches.open(PAGE_CACHE);
  await cache.put(key, res);
  const kept = await cache.keys();
  await Promise.all(kept.slice(0, Math.max(0, kept.length - MAX_PAGES)).map((k) => cache.delete(k)));
  // Forgotten while it was being written: take it out again.
  if (startedAt !== epoch) await caches.delete(PAGE_CACHE);
}

const isPage = (res) => res.ok && !res.redirected && (res.headers.get("content-type") || "").includes("text/html");

/** The records listed on a kept screen (today's buses, the cars in the yard), so each opens without having been tapped. */
async function followLinks(path, html) {
  const rule = FOLLOW[path];
  // A phone that saves data gets only the screens themselves.
  if (!rule || (self.navigator && self.navigator.connection && self.navigator.connection.saveData)) return;
  const id = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  const found = [...new Set(html.match(new RegExp(`${rule.under.replace(/[?.]/g, "\\$&")}${id}(?![0-9a-f/-])`, "g")) || [])].slice(0, rule.limit);
  for (const link of found.flatMap((record) => [record, ...(rule.also || []).map((part) => record + part)])) {
    const had = await (await caches.open(PAGE_CACHE)).match(link, { ignoreVary: true });
    const at = had ? Date.parse(had.headers.get("date") || "") : NaN;
    if (Date.now() - at < FOLLOW_AGAIN_MS) continue;
    await keepPage(link).catch(() => undefined);
  }
}

async function keepPage(path) {
  const startedAt = epoch;
  const res = await fetch(path, { credentials: "same-origin" });
  // Logged out (sent on to /login) or an error page: the copy that is there stays.
  if (!isPage(res)) return;
  const html = await res.clone().text();
  await storePage(path, res, startedAt);
  await cacheAssets(html);
  if (startedAt === epoch) await followLinks(path, html);
}

self.addEventListener("message", (event) => {
  if (event.origin && event.origin !== self.location.origin) return;
  const data = event.data || {};
  if (data.type === "keep-pages" && Array.isArray(data.paths)) {
    const paths = data.paths.filter((p) => typeof p === "string" && /^\/(?!\/)/.test(p)).slice(0, 10);
    event.waitUntil(
      Promise.all(paths.map((p) => keepPage(p).catch(() => undefined)))
        .then(dropOldAssets)
        .catch(() => undefined),
    );
  } else if (data.type === "forget-pages") {
    epoch += 1;
    forgetting = caches.delete(PAGE_CACHE).then(() => undefined);
    event.waitUntil(forgetting);
  }
});

self.addEventListener("install", (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL_CACHE, PAGE_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/**
 * The kept copy of this address, else of the same screen without its ?query, else the "no internet" page. Where the
 * query picks another record (another class), the screen without it would show the wrong one: EXACT.
 */
async function offlinePage(request, url) {
  return (
    (await caches.match(request, { ignoreVary: true })) ||
    (url.search && !EXACT.includes(url.pathname) ? await caches.match(url.pathname, { cacheName: PAGE_CACHE, ignoreVary: true }) : undefined) ||
    (await caches.match(PRECACHE_PAGES[0])) ||
    Response.error()
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(SHELL_CACHE).then((c) => c.put(request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  if (request.mode === "navigate") {
    const startedAt = epoch;
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (isPage(res)) event.waitUntil(storePage(request, res.clone(), startedAt).catch(() => undefined));
          return res;
        })
        .catch(() => offlinePage(request, url)),
    );
  }
});
