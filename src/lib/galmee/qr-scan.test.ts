import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import {
  cleanScan,
  codeFromScan,
  createQrReader,
  decodeQrFrame,
  scanProblem,
  scanStrings,
  torchSupported,
  viewfinderSquare,
  type BarcodeDetectorClass,
  type ScanFrame,
} from "./qr-scan";

/** Draws a QR code as an RGBA frame: `scale` pixels per module and a 4-module white margin. */
function qrFrame(text: string, opts: { scale?: number; invert?: boolean; pad?: number } = {}): ScanFrame {
  const scale = opts.scale ?? 4;
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const margin = 4;
  const pad = opts.pad ?? 0;
  const side = (n + margin * 2) * scale + pad * 2;
  const data = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const mx = Math.floor((x - pad) / scale) - margin;
      const my = Math.floor((y - pad) / scale) - margin;
      const dark = mx >= 0 && my >= 0 && mx < n && my < n && qr.modules.get(my, mx) === 1;
      const v = dark !== Boolean(opts.invert) ? 0 : 255;
      const i = (y * side + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { data, width: side, height: side };
}

const TICKET = "https://galmee-transport.vercel.app/t/A7K2MP";

describe("decodeQrFrame", () => {
  it("reads a ticket link from a drawn QR image", () => {
    expect(decodeQrFrame(qrFrame(TICKET))).toBe(TICKET);
  });
  it("reads a bare farmer card code inside a wider picture", () => {
    expect(decodeQrFrame(qrFrame("F-0042", { scale: 6, pad: 60 }))).toBe("F-0042");
  });
  it("reads a light-on-dark code only when asked to try inverted", () => {
    const inv = qrFrame("A7K2MP", { invert: true });
    expect(decodeQrFrame(inv)).toBeNull();
    expect(decodeQrFrame(inv, { tryInverted: true })).toBe("A7K2MP");
  });
  it("gives null for a blank frame and for a frame whose size does not match its data", () => {
    const blank = { data: new Uint8ClampedArray(100 * 100 * 4).fill(255), width: 100, height: 100 };
    expect(decodeQrFrame(blank)).toBeNull();
    expect(decodeQrFrame({ data: new Uint8ClampedArray(16), width: 100, height: 100 })).toBeNull();
    expect(decodeQrFrame({ data: new Uint8ClampedArray(0), width: 0, height: 0 })).toBeNull();
  });
});

describe("codeFromScan", () => {
  it("takes the code from a link under the expected path", () => {
    expect(codeFromScan(TICKET, { linkPath: "/t/" })).toBe("A7K2MP");
    expect(codeFromScan("https://galmee-transport.vercel.app/t/A7K2MP/", { linkPath: "/t" })).toBe("A7K2MP");
  });
  it("passes a bare code through, trimmed", () => {
    expect(codeFromScan("  A7K2MP \n", { linkPath: "/t/" })).toBe("A7K2MP");
    expect(codeFromScan("F-0042")).toBe("F-0042");
  });
  it("refuses a stranger's link and links with extra path parts", () => {
    expect(codeFromScan("https://pay.example.com/checkout/123", { linkPath: "/t/" })).toBeNull();
    expect(codeFromScan("https://galmee-transport.vercel.app/t/", { linkPath: "/t/" })).toBeNull();
    expect(codeFromScan("https://galmee-transport.vercel.app/t/A7K2MP/extra", { linkPath: "/t/" })).toBeNull();
  });
  it("without a link path returns the value as read", () => {
    expect(codeFromScan("https://pay.example.com/checkout/123")).toBe("https://pay.example.com/checkout/123");
  });
});

describe("cleanScan", () => {
  it("refuses empty, oversized and control-character values", () => {
    expect(cleanScan("   ")).toBeNull();
    expect(cleanScan("x".repeat(513))).toBeNull();
    expect(cleanScan("A7K\u0000MP")).toBeNull();
    expect(cleanScan("x".repeat(512))).toHaveLength(512);
  });
});

describe("viewfinderSquare", () => {
  it("is centred and 70% of the short side", () => {
    expect(viewfinderSquare(1280, 720)).toEqual({ x: 388, y: 108, size: 504 });
    expect(viewfinderSquare(0, 0)).toEqual({ x: 0, y: 0, size: 0 });
  });
});

describe("createQrReader", () => {
  const video = { videoWidth: 400, videoHeight: 300 } as HTMLVideoElement;

  it("uses the native detector when it reads QR codes", async () => {
    class Native {
      static async getSupportedFormats() {
        return ["ean_13", "qr_code"];
      }
      async detect() {
        return [{ rawValue: "  " }, { rawValue: " A7K2MP " }];
      }
    }
    const reader = await createQrReader({ detector: Native as unknown as BarcodeDetectorClass, makeCanvas: () => { throw new Error("no canvas expected"); } });
    expect(reader.kind).toBe("native");
    expect(await reader.read(video)).toBe("A7K2MP");
  });

  it("takes the bare code when a link is in view next to it, and the link when it is alone", async () => {
    const link = { rawValue: "https://t.me/GalmeeBot?start=tk_1" };
    let seen = [link, { rawValue: "A7K2MP" }];
    class Native {
      static async getSupportedFormats() {
        return ["qr_code"];
      }
      async detect() {
        return seen;
      }
    }
    const reader = await createQrReader({ detector: Native as unknown as BarcodeDetectorClass });
    expect(await reader.read(video)).toBe("A7K2MP");
    seen = [link];
    expect(await reader.read(video)).toBe(link.rawValue);
  });

  it("falls back to jsQR over the viewfinder square when the detector has no QR format", async () => {
    class BarcodesOnly {
      static async getSupportedFormats() {
        return ["ean_13"];
      }
    }
    const frame = qrFrame("F-0042", { scale: 5 });
    const drawn: number[][] = [];
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: (...args: unknown[]) => drawn.push(args.slice(1) as number[]),
        getImageData: () => frame,
      }),
    } as unknown as HTMLCanvasElement;
    const reader = await createQrReader({ detector: BarcodesOnly as unknown as BarcodeDetectorClass, makeCanvas: () => canvas });
    expect(reader.kind).toBe("jsqr");
    expect(await reader.read(video)).toBe("F-0042");
    expect(drawn[0]).toEqual([95, 45, 210, 210, 0, 0, 210, 210]);
    expect(await reader.read({ videoWidth: 0, videoHeight: 0 } as HTMLVideoElement)).toBeNull();
  });
});

describe("camera helpers", () => {
  it("reports the torch only when the track says so", () => {
    expect(torchSupported(null)).toBe(false);
    expect(torchSupported({ getCapabilities: () => ({}) } as unknown as MediaStreamTrack)).toBe(false);
    expect(torchSupported({ getCapabilities: () => ({ torch: true }) } as unknown as MediaStreamTrack)).toBe(true);
    expect(torchSupported({ getCapabilities: () => { throw new Error("x"); } } as unknown as MediaStreamTrack)).toBe(false);
  });
  it("names camera problems", () => {
    expect(scanProblem({ name: "NotAllowedError" })).toBe("denied");
    expect(scanProblem({ name: "NotFoundError" })).toBe("unsupported");
    expect(scanProblem(new Error("boom"))).toBe("failed");
  });
  it("has every string in am, om and en, falling back to English", () => {
    for (const lang of ["am", "om", "en"]) {
      const t = scanStrings(lang);
      for (const v of [t.scan, t.title, t.hint, t.cancel, t.torchOn, t.torchOff, t.manual, t.foreign, ...Object.values(t.problem)]) {
        expect(v.trim().length).toBeGreaterThan(0);
      }
    }
    expect(scanStrings("fr")).toBe(scanStrings("en"));
    expect(scanStrings("am").scan).not.toBe(scanStrings("en").scan);
  });
});
