import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isConnectionLoss, isOldPage, LOST_EVENT, lostStrings, steadily, steady, watchForms, type Lost } from "./steady";

const failed = () => new TypeError("Failed to fetch");
let heard: Lost[] = [];
const online = { value: true };

beforeEach(() => {
  heard = [];
  online.value = true;
  const target = new EventTarget();
  target.addEventListener(LOST_EVENT, (e) => heard.push((e as CustomEvent<Lost>).detail));
  vi.stubGlobal("window", target);
  vi.stubGlobal("navigator", { get onLine() { return online.value; } });
});
afterEach(() => vi.unstubAllGlobals());

describe("what counts as a lost connection", () => {
  it("knows how the browsers say it, and an answer that is not the app's", () => {
    for (const m of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "The network connection was lost."]) expect(isConnectionLoss(new TypeError(m)), m).toBe(true);
    expect(isConnectionLoss(new Error("An unexpected response was received from the server."))).toBe(true);
  });
  it("counts a server that could not do it, for example because its database did not answer", () => {
    expect(isConnectionLoss(Object.assign(new Error("An error occurred in the Server Components render."), { digest: "2338480215" }))).toBe(true);
    expect(isConnectionLoss(Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" }))).toBe(false);
  });
  it("leaves mistakes in the page and redirects alone", () => {
    expect(isConnectionLoss(new TypeError("Cannot read properties of undefined (reading 'ok')"))).toBe(false);
    expect(isConnectionLoss(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/x;307;" }))).toBe(false);
    expect(isConnectionLoss("Failed to fetch")).toBe(false);
  });
});

describe("a form on a bad connection", () => {
  it("keeps its last message and says that nothing was sent", async () => {
    online.value = false;
    const action = steady(async (prev: { error: string } | undefined, data: FormData): Promise<{ error: string } | undefined> => (void prev, void data, Promise.reject(failed())));
    expect(await action({ error: "errorName" }, new FormData())).toEqual({ error: "errorName" });
    expect(heard).toEqual(["offline"]);
  });
  it("says that it may have been saved when the connection broke on the way", async () => {
    await steady(async (): Promise<undefined> => Promise.reject(failed()))(undefined, new FormData());
    expect(heard).toEqual(["unsure"]);
  });
  it("is not emptied afterwards, only this once", async () => {
    vi.useFakeTimers();
    const doc = new EventTarget();
    const form = new EventTarget();
    const stop = watchForms(doc as unknown as Document);
    const submit = new Event("submit");
    Object.defineProperty(submit, "target", { value: form });
    doc.dispatchEvent(submit);
    await steady(async (): Promise<undefined> => Promise.reject(failed()))(undefined, new FormData());
    expect(form.dispatchEvent(new Event("reset", { cancelable: true }))).toBe(false);
    vi.advanceTimersByTime(3001);
    expect(form.dispatchEvent(new Event("reset", { cancelable: true }))).toBe(true);
    stop();
    vi.useRealTimers();
  });
  it("passes answers and real errors through", async () => {
    expect(await steady(async () => ({ error: "x" }))({ error: "" }, new FormData())).toEqual({ error: "x" });
    await expect(steady(async (): Promise<undefined> => Promise.reject(new Error("boom")))(undefined, new FormData())).rejects.toThrow("boom");
    expect(heard).toEqual([]);
  });
});

it("a page older than the app keeps what was typed and says to reload", async () => {
  const gone = () => Object.assign(new Error('Server Action "7f00" was not found on the server.'), { name: "UnrecognizedActionError" });
  expect(isOldPage(gone())).toBe(true);
  expect(isOldPage(failed())).toBe(false);
  expect(await steady(async (prev: { error: string }): Promise<{ error: string }> => (void prev, Promise.reject(gone())))({ error: "before" }, new FormData())).toEqual({ error: "before" });
  await steadily(() => Promise.reject(gone()))();
  expect(heard).toEqual(["old", "old"]);
  for (const lang of ["en", "am", "om"]) expect(lostStrings(lang).old).not.toBe("");
});

it("a button on a bad connection ends quietly", async () => {
  await steadily(() => Promise.reject(failed()))();
  expect(heard).toEqual(["unsure"]);
  await expect(steadily(() => Promise.reject(new Error("boom")))()).rejects.toThrow("boom");
});

it("speaks the person's language", () => {
  expect(lostStrings("om").offline).toMatch(/^Interneetiin/);
  expect(lostStrings("xx").close).toBe("Close");
});
