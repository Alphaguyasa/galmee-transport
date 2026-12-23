// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/lib/galmee/a11y-check";
import { PhotoQueueFullError, photoStrings, type PhotoJob, type PhotoQueue, type ShrinkOutcome } from "@/lib/galmee/photo-queue";
import { PhotoCapture, PhotosWaiting, usePhotoJobs } from "./photo-capture";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const t = photoStrings("en");
const small = new Blob(["x"], { type: "image/jpeg" });

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const show = (props: Partial<Parameters<typeof PhotoCapture>[0]> = {}) =>
  act(async () => root.render(createElement(PhotoCapture, { lang: "en", onPhoto: async () => {}, shrink: async (): Promise<ShrinkOutcome> => ({ ok: true, blob: small }), ...props })));
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
const press = (text: string) => act(async () => button(text)!.click());
async function pick() {
  const input = host.querySelector("input")!;
  Object.defineProperty(input, "files", { value: [new File(["photo"], "a.jpg", { type: "image/jpeg" })], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

describe("PhotoCapture", () => {
  it("shows the photo for a look and hands over the small one", async () => {
    const onPhoto = vi.fn(async () => {});
    await show({ onPhoto });
    await pick();
    expect(host.querySelector("img")?.alt).toBe(t.preview);
    expect(document.activeElement).toBe(button(t.use));
    await press(t.use);
    expect(onPhoto).toHaveBeenCalledExactlyOnceWith(small);
    expect(host.querySelector("img")).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:photo");
  });
  it("keeps the photo on the screen when it could not be kept, with the reason", async () => {
    await show({ onPhoto: async () => { throw new PhotoQueueFullError(); } });
    await pick();
    await press(t.use);
    expect(host.querySelector("[role=alert]")?.textContent).toBe(t.problem.full);
    expect(host.querySelector("img")).not.toBeNull();
  });
  it("says why a file was not taken, and cancel drops the photo", async () => {
    await show({ shrink: async () => ({ ok: false, reason: "not_an_image" }) });
    await pick();
    expect(host.querySelector("[role=alert]")?.textContent).toBe(t.problem.not_an_image);
    const onPhoto = vi.fn(async () => {});
    await show({ onPhoto });
    await pick();
    await press(t.cancel);
    expect(host.querySelector("img")).toBeNull();
    expect(onPhoto).not.toHaveBeenCalled();
  });
  it("cannot be pressed twice while the photo is being kept", async () => {
    let finish: () => void = () => {};
    const onPhoto = vi.fn(() => new Promise<void>((r) => (finish = r)));
    await show({ onPhoto });
    await pick();
    await press(t.use);
    expect(button(t.use)!.disabled).toBe(true);
    await act(async () => finish());
    expect(onPhoto).toHaveBeenCalledTimes(1);
  });
  it.each(["am", "om", "en"])("passes axe in %s, before and after taking a photo", async (lang) => {
    await show({ lang });
    const before = host.innerHTML;
    await pick();
    const after = host.innerHTML;
    expect(await axeViolations(before, lang)).toEqual([]);
    expect(await axeViolations(after, lang)).toEqual([]);
  });
});

describe("waiting photos", () => {
  it("follows the queue", async () => {
    let jobs = [{ id: "a" }, { id: "b" }] as PhotoJob[];
    let tell = () => {};
    const queue = { list: async () => jobs, subscribe: (fn: () => void) => ((tell = fn), () => {}) } as unknown as PhotoQueue;
    const Probe = () => createElement(PhotosWaiting, { lang: "en", count: usePhotoJobs(queue, "r").length });
    await act(async () => root.render(createElement(Probe)));
    expect(host.textContent).toBe(t.waiting(2));
    jobs = [];
    await act(async () => tell());
    expect(host.textContent).toBe("");
  });
});
