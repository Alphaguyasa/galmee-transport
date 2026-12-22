// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QrScanner } from "./qr-scanner";
import type { QrReader } from "@/lib/galmee/qr-scan";
import { axeViolations } from "@/lib/galmee/a11y-check";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const getUserMedia = vi.fn();

function fakeStream(opts: { torch?: boolean } = {}) {
  const track = {
    stop: vi.fn(),
    getCapabilities: () => (opts.torch ? { torch: true } : {}),
    applyConstraints: vi.fn(async () => {}),
  };
  return { track, stream: { getTracks: () => [track], getVideoTracks: () => [track] } };
}

beforeEach(() => {
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  Object.defineProperty(HTMLMediaElement.prototype, "readyState", { get: () => 4, configurable: true });
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  getUserMedia.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const reader = (values: (string | null)[]): (() => Promise<QrReader>) => {
  let i = 0;
  return async () => ({ kind: "native", read: async () => values[Math.min(i++, values.length - 1)] });
};

async function mount(props: Partial<Parameters<typeof QrScanner>[0]> = {}) {
  const onCode = vi.fn();
  const onManual = vi.fn();
  await act(async () => {
    root.render(createElement(QrScanner, { lang: "en", onCode, onManual, linkPath: "/t/", createReader: reader([null]), ...props }));
  });
  return { onCode, onManual };
}

const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 200)); });

describe("QrScanner", () => {
  it("hands over the code from a scanned ticket link and closes the viewfinder", async () => {
    const { track, stream } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { onCode, onManual } = await mount({ createReader: reader([null, "https://galmee-transport.vercel.app/t/A7K2MP"]) });
    await act(async () => button("Scan QR code")!.click());
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    await settle();
    expect(onCode).toHaveBeenCalledWith("A7K2MP");
    expect(onManual).not.toHaveBeenCalled();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(track.stop).toHaveBeenCalled();
  });

  it("keeps scanning past a stranger's QR code and says so", async () => {
    getUserMedia.mockResolvedValue(fakeStream().stream);
    const { onCode } = await mount({ createReader: reader(["https://pay.example.com/x"]) });
    await act(async () => button("Scan QR code")!.click());
    await settle();
    expect(onCode).not.toHaveBeenCalled();
    expect(host.textContent).toContain("This QR code is not one of ours");
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("fires the manual fallback when the person chooses to type the code", async () => {
    getUserMedia.mockResolvedValue(fakeStream().stream);
    const { onManual, onCode } = await mount();
    await act(async () => button("Scan QR code")!.click());
    await act(async () => button("Type the code")!.click());
    expect(onManual).toHaveBeenCalledWith("chosen");
    expect(onCode).not.toHaveBeenCalled();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it("fires the manual fallback with the reason when the camera is refused", async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    const { onManual } = await mount({ lang: "am" });
    await act(async () => button("QR ኮድ አንብብ")!.click());
    await settle();
    expect(onManual).toHaveBeenCalledWith("denied");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("የካሜራ ፈቃድ ተከልክሏል");
  });

  it("shows the torch switch only on a camera with a light, and switches it", async () => {
    const { track, stream } = fakeStream({ torch: true });
    getUserMedia.mockResolvedValue(stream);
    await mount();
    await act(async () => button("Scan QR code")!.click());
    await settle();
    const torch = button("Light on")!;
    expect(torch.getAttribute("aria-pressed")).toBe("false");
    await act(async () => torch.click());
    expect(track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
    expect(button("Light off")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("has no torch switch on a camera without a light, and no scan button without camera access", async () => {
    getUserMedia.mockResolvedValue(fakeStream().stream);
    await mount();
    await act(async () => button("Scan QR code")!.click());
    await settle();
    expect(button("Light on")).toBeUndefined();
    act(() => root.unmount());
    root = createRoot(host);
    Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });
    await mount();
    expect(button("Scan QR code")).toBeUndefined();
  });

  it.each(["am", "om", "en"])("open viewfinder with torch passes the axe checks in %s", async (lang) => {
    getUserMedia.mockResolvedValue(fakeStream({ torch: true }).stream);
    await mount({ lang });
    await act(async () => host.querySelector("button")!.click());
    await settle();
    expect(host.querySelectorAll("button").length).toBe(4);
    expect(await axeViolations(host.innerHTML, lang)).toEqual([]);
  });
});
