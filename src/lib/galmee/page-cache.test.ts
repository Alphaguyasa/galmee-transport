import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { claimPages, createPageKeeper, forgetPages, isKeepable, KEEP_AGAIN_MS, logoutBlock, logoutText, OWNER_KEY } from "./page-cache";

describe("which screens are kept", () => {
  it("keeps screens, never files, server routes or logged-out pages", () => {
    for (const p of ["/", "/sell", "/customers/1f0c", "/reports/profit"]) expect(isKeepable(p), p).toBe(true);
    for (const p of ["", "sell", "//evil.test", "/api/export", "/login", "/join/ABC", "/offline", "/stock.csv", "/a?b=1", "/_next/x"]) {
      expect(isKeepable(p), p).toBe(false);
    }
  });

  it("keeps a query only on the screens where it picks a record", () => {
    const own = ["/attendance"];
    expect(isKeepable("/attendance?class=1f0c-7&day=2026-12-23", own)).toBe(true);
    for (const p of ["/marks?class=1", "/attendance?next=//evil.test", "/attendance?q=<b>", "/login?a=1"]) expect(isKeepable(p, own), p).toBe(false);
    const post = vi.fn();
    const keeper = createPageKeeper({ always: [], withQuery: own, target: () => ({ postMessage: post }), now: () => 0, isOnline: () => true, savesData: () => false });
    expect(keeper.keep("/attendance?class=a")).toEqual(["/attendance?class=a"]);
    expect(keeper.keep("/attendance?class=b")).toEqual(["/attendance?class=b"]);
  });

  function setup() {
    const post = vi.fn();
    const state = { now: 0, online: true, saves: false, worker: true };
    const keeper = createPageKeeper({
      always: ["/", "/sell"],
      target: () => (state.worker ? { postMessage: post } : null),
      now: () => state.now,
      isOnline: () => state.online,
      savesData: () => state.saves,
    });
    return { keeper, post, state };
  }

  it("asks for the open screen and the main ones once, and again only after a while", () => {
    const { keeper, post, state } = setup();
    expect(keeper.keep("/stock")).toEqual(["/stock", "/", "/sell"]);
    expect(post).toHaveBeenCalledWith({ type: "keep-pages", paths: ["/stock", "/", "/sell"] });
    expect(keeper.keep("/stock")).toEqual([]);
    expect(keeper.keep("/owed")).toEqual(["/owed"]);
    state.now = KEEP_AGAIN_MS;
    expect(keeper.keep("/stock")).toEqual(["/stock", "/", "/sell"]);
  });

  it("keeps trying until there is a network and a worker", () => {
    const { keeper, post, state } = setup();
    state.online = false;
    expect(keeper.keep("/")).toEqual([]);
    state.online = true;
    state.worker = false;
    expect(keeper.keep("/")).toEqual([]);
    expect(post).not.toHaveBeenCalled();
    state.worker = true;
    expect(keeper.keep("/")).toEqual(["/", "/sell"]);
  });

  it("keeps only the main screens when the phone saves data", () => {
    const { keeper, state } = setup();
    state.saves = true;
    expect(keeper.keep("/customers/1")).toEqual(["/", "/sell"]);
  });
});

it("never fetches a screen again whose opening is recorded", () => {
  const post = vi.fn();
  const keeper = createPageKeeper({ always: ["/"], skip: ["/patients/*", "/visits/*/certificate"], target: () => ({ postMessage: post }), now: () => 0, isOnline: () => true, savesData: () => false });
  expect(keeper.keep("/patients/1f0c")).toEqual(["/"]);
  expect(keeper.keep("/patients/1f0c/edit")).toEqual([]);
  expect(keeper.keep("/visits/7/certificate")).toEqual([]);
  expect(keeper.keep("/visits/7")).toEqual(["/visits/7"]);
  expect(keeper.keep("/patients")).toEqual(["/patients"]);
});

describe("whose pages they are", () => {
  it("notices another person's login, not the first one or the same one", () => {
    const m = new Map<string, string>();
    const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(claimPages("a", storage)).toBe(false);
    expect(claimPages("a", storage)).toBe(false);
    expect(claimPages("b", storage)).toBe(true);
    expect(m.get(OWNER_KEY)).toBe("b");
  });

  it("does not fail when the browser has no storage", () => {
    const no = () => {
      throw new Error("denied");
    };
    expect(claimPages("a", { getItem: no, setItem: no })).toBe(false);
  });

  it("removes every page cache and leaves the app's own files", async () => {
    const gone: string[] = [];
    const post = vi.fn();
    const store = { keys: async () => ["galmee-shell-v2", "galmee-pages-v2", "galmee-pages-v1"], delete: async (k: string) => gone.push(k) > 0 };
    await forgetPages(store, { postMessage: post });
    expect(gone.sort()).toEqual(["galmee-pages-v1", "galmee-pages-v2"]);
    expect(post).toHaveBeenCalledWith({ type: "forget-pages" });
  });
});

describe("log out", () => {
  it("waits for unsent records first, then for the network", () => {
    expect(logoutBlock(2, true)).toBe("waiting");
    expect(logoutBlock(2, false)).toBe("waiting");
    expect(logoutBlock(0, false)).toBe("offline");
    expect(logoutBlock(0, true)).toBeNull();
  });

  it("says why, in the person's language", () => {
    expect(logoutText("waiting", 1, "en")).toMatch(/^1 record is /);
    expect(logoutText("waiting", 3, "en")).toMatch(/^3 records are /);
    expect(logoutText("waiting", 3, "am")).toContain("3 መዝገብ");
    expect(logoutText("waiting", 3, "om")).toContain("Galmeen 3");
    expect(logoutText("offline", 0, "xx")).toBe("Connect to the internet to log out.");
  });
});

/** Runs the app's real public/sw.js with stand-ins for the browser's caches and network. */
function loadWorker(answer: (path: string) => Promise<Response> | Response, follow = "{}", exact = "[]") {
  const origin = "https://app.test";
  const boxes = new Map<string, Map<string, Response>>();
  const keyOf = (r: string | { url: string }) => new URL(typeof r === "string" ? r : r.url, origin).href;
  const open = async (name: string) => {
    if (!boxes.has(name)) boxes.set(name, new Map());
    return {
      addAll: async (paths: string[]) => {
        for (const p of paths) boxes.get(name)?.set(keyOf(p), await go(p));
      },
      match: async (r: string | { url: string }) => boxes.get(name)?.get(keyOf(r))?.clone(),
      put: async (r: string | { url: string }, res: Response) => {
        const box = boxes.get(name) ?? new Map<string, Response>();
        boxes.set(name, box);
        box.delete(keyOf(r));
        box.set(keyOf(r), res);
      },
      keys: async () => [...(boxes.get(name)?.keys() ?? [])].map((url) => ({ url })),
      delete: async (r: { url: string }) => boxes.get(name)?.delete(r.url) ?? false,
    };
  };
  const listeners: Record<string, (e: unknown) => void> = {};
  const net = { down: false };
  const go = async (r: string | { url: string }) => {
    if (net.down) throw new TypeError("Failed to fetch");
    const url = new URL(keyOf(r));
    return answer(url.pathname + url.search);
  };
  const context = createContext({
    self: { addEventListener: (t: string, f: (e: unknown) => void) => (listeners[t] = f), location: { origin }, skipWaiting: () => undefined, clients: { claim: () => undefined } },
    caches: {
      open,
      keys: async () => [...boxes.keys()],
      delete: async (n: string) => boxes.delete(n),
      match: async (r: string | { url: string }, o?: { cacheName?: string }) => {
        for (const [n, box] of boxes) if ((!o?.cacheName || o.cacheName === n) && box.has(keyOf(r))) return box.get(keyOf(r))?.clone();
        return undefined;
      },
    },
    fetch: go,
    URL,
    Response,
    Promise,
    Set,
    Date,
  });
  runInContext(readFileSync("public/sw.js", "utf8").replace(/^const FOLLOW = [^;]*;$/m, `const FOLLOW = ${follow};`).replace(/^const EXACT = [^;]*;$/m, `const EXACT = ${exact};`), context);
  const fire = async (type: string, extra: Record<string, unknown>) => {
    const waits: Promise<unknown>[] = [];
    let reply: Promise<Response> | undefined;
    listeners[type]({ ...extra, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (reply = p) });
    const res = await reply;
    for (let i = 0; i < waits.length; i++) await waits[i];
    return res;
  };
  const pages = () => [...boxes].filter(([n]) => n.startsWith("galmee-pages-")).flatMap(([, b]) => [...b.keys()].map((u) => u.slice(origin.length)));
  return {
    net,
    pages,
    message: (data: unknown, from = origin) => fire("message", { data, origin: from }),
    open: async (path: string) => (await fire("fetch", { request: { method: "GET", mode: "navigate", url: origin + path } }))?.text(),
    shell: (path: string) => [...boxes].some(([n, b]) => n.startsWith("galmee-shell-") && b.has(origin + path)),
    install: () => fire("install", {}),
  };
}

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });

describe("public/sw.js", () => {
  it("opens a kept screen, with its scripts, when the network is gone", async () => {
    const sw = loadWorker((p) => (p.startsWith("/_next/") ? new Response("js") : html(`page ${p} <script src="/_next/static/chunks/a1.js"></script>`)));
    await sw.install();
    await sw.message({ type: "keep-pages", paths: ["/customers", "/sell"] });
    expect(sw.pages()).toEqual(["/customers", "/sell"]);
    expect(sw.shell("/_next/static/chunks/a1.js")).toBe(true);
    sw.net.down = true;
    expect(await sw.open("/customers")).toContain("page /customers");
    expect(await sw.open("/customers?q=abebe")).toContain("page /customers");
    expect(await sw.open("/reports")).toContain("page /offline");
  });

  it("keeps each record behind a ?query, and never shows one in place of another", async () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const links = [1, 2].map((n) => `<a href="/attendance?class=${id(n)}&amp;day=1">${n}</a>`).join("");
    const sw = loadWorker((p) => html(`page ${p} ${p === "/attendance" ? links : ""}`), '{ "/attendance": { under: "/attendance?class=", limit: 12 } }', '["/attendance"]');
    await sw.install();
    await sw.message({ type: "keep-pages", paths: ["/attendance"] });
    expect(sw.pages()).toEqual(["/attendance", `/attendance?class=${id(1)}`, `/attendance?class=${id(2)}`]);
    sw.net.down = true;
    expect(await sw.open(`/attendance?class=${id(2)}`)).toContain(`page /attendance?class=${id(2)}`);
    expect(await sw.open(`/attendance?class=${id(3)}`)).toContain("page /offline");
  });

  it("keeps nothing for a logged-out visitor, an error, a file or a message from elsewhere", async () => {
    const sw = loadWorker((p) => {
      if (p === "/csv") return new Response("a,b", { headers: { "content-type": "text/csv" } });
      if (p === "/broken") return new Response("no", { status: 500, headers: { "content-type": "text/html" } });
      const res = html("login");
      Object.defineProperty(res, "redirected", { value: true });
      return res;
    });
    await sw.message({ type: "keep-pages", paths: ["/csv", "/broken", "/sell", "//evil.test/x", 7] });
    await sw.message({ type: "keep-pages", paths: ["/sell"] }, "https://evil.test");
    expect(sw.pages()).toEqual([]);
  });

  it("removes every page on forget, also one still on its way", async () => {
    let arrive: (r: Response) => void = () => undefined;
    const sw = loadWorker((p) => (p === "/slow" ? new Promise<Response>((r) => (arrive = r)) : html(p)));
    await sw.message({ type: "keep-pages", paths: ["/", "/owed"] });
    const slow = sw.message({ type: "keep-pages", paths: ["/slow"] });
    await sw.message({ type: "forget-pages" });
    arrive(html("the last person's debts"));
    await slow;
    expect(sw.pages()).toEqual([]);
    await sw.message({ type: "keep-pages", paths: ["/"] });
    expect(sw.pages()).toEqual(["/"]);
  });

  it("also keeps the records listed on a screen, up to the limit, and not again within the hour", async () => {
    const asked: string[] = [];
    const id = (n: number) => `/jobs/00000000-0000-4000-8000-00000000000${n}`;
    const sw = loadWorker(
      (p) => {
        asked.push(p);
        const list = p === "/" ? `<a href="${id(1)}"><a href="${id(2)}/print"><a href="${id(2)}"><a href="${id(1)}"><a href="${id(3)}">` : p;
        return new Response(list, { headers: { "content-type": "text/html", date: new Date().toUTCString() } });
      },
      '{ "/": { under: "/jobs/", limit: 2, also: ["/pay"] } }',
    );
    await sw.message({ type: "keep-pages", paths: ["/"] });
    const kept = ["/", id(1), `${id(1)}/pay`, id(2), `${id(2)}/pay`];
    expect(sw.pages()).toEqual(kept);
    await sw.message({ type: "keep-pages", paths: ["/"] });
    expect(asked).toEqual([...kept, "/"]);
  });

  it("throws away the build files of older versions, not those a kept screen needs", async () => {
    const day = 24 * 60 * 60 * 1000;
    const start = Date.parse("2026-12-01T06:00:00Z");
    let version = 1;
    vi.useFakeTimers({ now: start });
    try {
      const js = () => new Response("js", { headers: { date: new Date().toUTCString() } });
      const sw = loadWorker((p) => (p.startsWith("/_next/") ? js() : html(`${p} <script src="/_next/static/chunks/v${version}.js"></script>`)));
      const asset = (v: number) => sw.shell(`/_next/static/chunks/v${v}.js`);
      await sw.message({ type: "keep-pages", paths: ["/", "/old"] });
      version = 2;
      await sw.message({ type: "keep-pages", paths: ["/"] });
      version = 3;
      vi.setSystemTime(start + 2 * day);
      await sw.message({ type: "keep-pages", paths: ["/"] });
      expect([asset(1), asset(2), asset(3)]).toEqual([true, true, true]);
      vi.setSystemTime(start + 8 * day);
      await sw.message({ type: "keep-pages", paths: ["/"] });
      // "/old" still opens without a network with the files of its own version.
      expect([asset(1), asset(2), asset(3)]).toEqual([true, false, true]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("makes room by dropping the oldest screens", async () => {
    const sw = loadWorker((p) => html(p));
    for (let i = 0; i < 85; i++) await sw.message({ type: "keep-pages", paths: [`/customers/${i}`] });
    expect(sw.pages()).toHaveLength(80);
    expect(sw.pages()[0]).toBe("/customers/5");
  });
});
