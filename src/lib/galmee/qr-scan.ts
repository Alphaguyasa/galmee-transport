import jsQR from "jsqr";

/**
 * QR scan mode for the camera kit: reads a QR code from camera frames, using the browser's Barcode Detection
 * API where it reads QR codes (Chrome on Android) and the bundled jsQR decoder everywhere else (iPhone Safari,
 * Firefox, older Android browsers). Nothing here touches the network. The component is
 * `src/components/galmee/qr-scanner.tsx`; it always offers typing the code by hand as well.
 */

/** One RGBA frame, as `CanvasRenderingContext2D.getImageData` returns it. */
export type ScanFrame = { data: Uint8ClampedArray; width: number; height: number };

/** Longest payload a scan may return. Ticket links and card codes are far shorter; anything longer is not ours. */
export const MAX_SCAN_LENGTH = 512;

/** Reads a QR code from one frame with jsQR. Returns the trimmed text, or null when no code is found. */
export function decodeQrFrame(frame: ScanFrame, opts: { tryInverted?: boolean } = {}): string | null {
  if (frame.width <= 0 || frame.height <= 0 || frame.data.length < frame.width * frame.height * 4) return null;
  const found = jsQR(frame.data, frame.width, frame.height, {
    inversionAttempts: opts.tryInverted ? "attemptBoth" : "dontInvert",
  });
  return cleanScan(found?.data ?? "");
}

/**
 * The square in the middle of the picture that is read (and drawn as the viewfinder): a side of 70% of the
 * shorter edge. Reading only this square keeps jsQR fast enough for every frame on a cheap phone.
 */
export function viewfinderSquare(width: number, height: number): { x: number; y: number; size: number } {
  const size = Math.max(0, Math.floor((Math.min(width, height) * 7) / 10));
  return { x: Math.floor((width - size) / 2), y: Math.floor((height - size) / 2), size };
}

/** Trims a decoded value and refuses empty, oversized or control-character payloads. */
export function cleanScan(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > MAX_SCAN_LENGTH) return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}

/**
 * The code inside a scanned value. Galmee QR codes are either the bare code ("A7K2MP", "F-0042") or a link
 * whose last path part is the code (`https://<app>/t/A7K2MP`). With `linkPath` ("/t/"), a link is accepted only
 * when its path starts with it, and the part after it is returned; other links give null, so a stranger's QR
 * (a payment link, a website) is never taken for a ticket. Without `linkPath`, the value is returned as read.
 */
export function codeFromScan(raw: string, opts: { linkPath?: string } = {}): string | null {
  const value = cleanScan(raw);
  if (!value || !opts.linkPath) return value;
  if (!/^https?:\/\//i.test(value)) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const prefix = opts.linkPath.endsWith("/") ? opts.linkPath : `${opts.linkPath}/`;
  if (!url.pathname.startsWith(prefix)) return null;
  const rest = url.pathname.slice(prefix.length).replace(/\/+$/, "");
  if (!rest || rest.includes("/")) return null;
  try {
    return cleanScan(decodeURIComponent(rest));
  } catch {
    return null;
  }
}

// The Barcode Detection API is not in TypeScript's DOM types yet.
type DetectedBarcode = { rawValue: string };
type BarcodeDetectorInstance = { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> };
export type BarcodeDetectorClass = {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats(): Promise<string[]>;
};

/** Reads one code (or null) from a video frame. */
export type QrReader = { kind: "native" | "jsqr"; read(video: HTMLVideoElement): Promise<string | null> };

/**
 * Picks the reader: the native detector when it lists `qr_code`, else jsQR over a canvas copy of the
 * viewfinder square. `detector` and `makeCanvas` are injectable for tests.
 */
export async function createQrReader(
  deps: {
    detector?: BarcodeDetectorClass | null;
    makeCanvas?: () => HTMLCanvasElement;
  } = {},
): Promise<QrReader> {
  const cls = deps.detector === undefined ? nativeDetector() : deps.detector;
  if (cls) {
    try {
      if ((await cls.getSupportedFormats()).includes("qr_code")) {
        const detector = new cls({ formats: ["qr_code"] });
        return {
          kind: "native",
          async read(video) {
            const codes = await detector.detect(video);
            const read = codes.map((c) => cleanScan(c.rawValue)).filter((v): v is string => Boolean(v));
            // A paper may carry a link next to the code itself; with both in view the bare code is the one meant.
            return read.find((v) => !/^https?:/i.test(v)) ?? read[0] ?? null;
          },
        };
      }
    } catch {
      // Fall through to jsQR.
    }
  }
  const canvas = (deps.makeCanvas ?? (() => document.createElement("canvas")))();
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let inverted = false;
  return {
    kind: "jsqr",
    async read(video) {
      if (!ctx || !video.videoWidth || !video.videoHeight) return null;
      const sq = viewfinderSquare(video.videoWidth, video.videoHeight);
      // Large frames are scaled down: jsQR on 480 px is quick and still reads a ticket QR held at arm's length.
      const side = Math.min(sq.size, 480);
      if (side <= 0) return null;
      canvas.width = side;
      canvas.height = side;
      ctx.drawImage(video, sq.x, sq.y, sq.size, sq.size, 0, 0, side, side);
      const frame = ctx.getImageData(0, 0, side, side);
      // Alternate plain and inverted reads, so a light-on-dark code (a phone screen in dark mode) is read too
      // without doubling the work on every frame.
      inverted = !inverted;
      return decodeQrFrame(frame, { tryInverted: inverted });
    },
  };
}

function nativeDetector(): BarcodeDetectorClass | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector ?? null;
}

/** True when the page may open the camera at all (https or localhost, and a browser with getUserMedia). */
export function cameraAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext === true &&
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function"
  );
}

/** Whether the camera track can switch its light on (most Android phones; not iPhone Safari). */
export function torchSupported(track: MediaStreamTrack | null | undefined): boolean {
  if (!track || typeof track.getCapabilities !== "function") return false;
  try {
    return (track.getCapabilities() as { torch?: boolean }).torch === true;
  } catch {
    return false;
  }
}

/** Switches the torch; returns false when the phone refused. */
export async function setTorch(track: MediaStreamTrack, on: boolean): Promise<boolean> {
  try {
    await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
    return true;
  } catch {
    return false;
  }
}

/** Why the camera could not be used. */
export type ScanProblem = "denied" | "failed" | "unsupported";

export function scanProblem(e: unknown): ScanProblem {
  if (e instanceof DOMException || (e && typeof e === "object" && "name" in e)) {
    const name = String((e as { name: unknown }).name);
    if (name === "NotAllowedError" || name === "SecurityError") return "denied";
    if (name === "NotFoundError" || name === "OverconstrainedError") return "unsupported";
  }
  return "failed";
}

export type ScanStrings = {
  scan: string;
  title: string;
  hint: string;
  cancel: string;
  torchOn: string;
  torchOff: string;
  manual: string;
  foreign: string;
  problem: Record<ScanProblem, string>;
};

const STRINGS: Record<"am" | "om" | "en", ScanStrings> = {
  en: {
    scan: "Scan QR code",
    title: "Point the camera at the QR code",
    hint: "Hold the code inside the square.",
    cancel: "Cancel",
    torchOn: "Light on",
    torchOff: "Light off",
    manual: "Type the code",
    foreign: "This QR code is not one of ours. Try another code, or type it.",
    problem: {
      denied: "Camera permission was refused. Allow the camera in the browser settings, or type the code.",
      failed: "Could not open the camera. Type the code instead.",
      unsupported: "This phone has no camera the page can use. Type the code instead.",
    },
  },
  am: {
    scan: "QR ኮድ አንብብ",
    title: "ካሜራውን ወደ QR ኮዱ ያዙሩ",
    hint: "ኮዱን በካሬው ውስጥ ያድርጉት።",
    cancel: "ተው",
    torchOn: "መብራት አብራ",
    torchOff: "መብራት አጥፋ",
    manual: "ኮዱን ጻፍ",
    foreign: "ይህ QR ኮድ የእኛ አይደለም። ሌላ ኮድ ይሞክሩ ወይም ይጻፉ።",
    problem: {
      denied: "የካሜራ ፈቃድ ተከልክሏል። በአሳሹ ቅንብር ካሜራውን ይፍቀዱ ወይም ኮዱን ይጻፉ።",
      failed: "ካሜራውን መክፈት አልተቻለም። ኮዱን ይጻፉ።",
      unsupported: "ይህ ስልክ ገጹ ሊጠቀምበት የሚችል ካሜራ የለውም። ኮዱን ይጻፉ።",
    },
  },
  om: {
    scan: "Koodii QR dubbisi",
    title: "Kaameraa gara koodii QR sanaatti qajeelchi",
    hint: "Koodicha iskuweerii keessa qabi.",
    cancel: "Dhiisi",
    torchOn: "Ifa qabsiisi",
    torchOff: "Ifa dhaamsi",
    manual: "Koodicha barreessi",
    foreign: "Koodiin QR kun kan keenya miti. Koodii biraa yaali, ykn barreessi.",
    problem: {
      denied: "Hayyamni kaameraa dhorkameera. Qindaa’ina biraawuzarii keessatti kaameraa hayyami, ykn koodicha barreessi.",
      failed: "Kaameraa banuun hin danda’amne. Koodicha barreessi.",
      unsupported: "Bilbilli kun kaameraa fuulli kun itti fayyadamu hin qabu. Koodicha barreessi.",
    },
  },
};

/** The string table for a language; anything unknown falls back to English. */
export function scanStrings(lang: string): ScanStrings {
  return STRINGS[lang as keyof typeof STRINGS] ?? STRINGS.en;
}
