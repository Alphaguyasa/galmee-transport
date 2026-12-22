"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Flashlight, FlashlightOff, Keyboard, QrCode, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  cameraAvailable,
  codeFromScan,
  createQrReader,
  scanProblem,
  scanStrings,
  setTorch,
  torchSupported,
  type QrReader,
  type ScanProblem,
} from "@/lib/galmee/qr-scan";

const noSubscribe = () => () => {};

/** Why the hand-typed path was asked for: the person chose it, or the camera could not be used. */
export type ManualReason = "chosen" | ScanProblem;

/**
 * QR scan mode of the camera kit. A "Scan QR code" button opens a full-screen viewfinder on the back camera,
 * reads the first QR code (native detector or jsQR, see `qr-scan.ts`), closes and hands the code to `onCode`.
 * The torch button shows only on phones whose camera has a light. "Type the code" closes the viewfinder and calls
 * `onManual("chosen")`; when the camera is refused or missing, the viewfinder closes, the reason is shown and
 * `onManual(reason)` fires, so the screen can put the cursor in its own code field. On a browser without camera
 * access the scan button is not shown and the screen's code field is the only path.
 */
export function QrScanner({
  lang,
  onCode,
  onManual,
  linkPath,
  disabled,
  label,
  createReader = createQrReader,
}: {
  lang: string;
  onCode: (code: string) => void;
  onManual?: (reason: ManualReason) => void;
  /** Accept links only under this path ("/t/"), returning the part after it; bare codes always pass. */
  linkPath?: string;
  disabled?: boolean;
  /** Button text; defaults to "Scan QR code" in the screen's language. */
  label?: string;
  /** Picks the decoder; tests pass a stand-in. */
  createReader?: () => Promise<QrReader>;
}) {
  const t = scanStrings(lang);
  // Camera access never changes while the page is open; the server render (false) hides the button.
  const supported = useSyncExternalStore(noSubscribe, cameraAvailable, () => false);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<ScanProblem | null>(null);
  const [foreign, setForeign] = useState(false);
  const [torch, setTorchState] = useState<"none" | "off" | "on">("none");
  const videoRef = useRef<HTMLVideoElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const latest = useRef({ onCode, onManual, linkPath, createReader });

  useEffect(() => {
    latest.current = { onCode, onManual, linkPath, createReader };
  }, [onCode, onManual, linkPath, createReader]);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let lastForeign = "";
    const opener = openerRef.current;
    cancelRef.current?.focus();

    const stop = () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      trackRef.current = null;
    };

    (async () => {
      try {
        const reader = await latest.current.createReader();
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        const video = videoRef.current;
        if (stopped || !video) {
          stop();
          return;
        }
        const track = stream.getVideoTracks()[0] ?? null;
        trackRef.current = track;
        setTorchState(torchSupported(track) ? "off" : "none");
        video.srcObject = stream;
        await video.play();
        const tick = async () => {
          if (stopped) return;
          if (video.readyState >= 2) {
            try {
              const raw = await reader.read(video);
              if (raw && !stopped) {
                const code = codeFromScan(raw, { linkPath: latest.current.linkPath });
                if (code) {
                  stop();
                  navigator.vibrate?.(40);
                  setOpen(false);
                  latest.current.onCode(code);
                  return;
                }
                if (raw !== lastForeign) {
                  lastForeign = raw;
                  setForeign(true);
                }
              }
            } catch {
              // A frame that cannot be read is skipped; the next one is tried.
            }
          }
          timer = setTimeout(tick, reader.kind === "native" ? 80 : 140);
        };
        timer = setTimeout(tick, 0);
      } catch (e) {
        if (stopped) return;
        stop();
        const why = scanProblem(e);
        setOpen(false);
        setProblem(why);
        latest.current.onManual?.(why);
      }
    })();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      stop();
      setTorchState("none");
      setForeign(false);
      opener?.focus();
    };
  }, [open]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || torch === "none") return;
    const next = torch === "off";
    if (await setTorch(track, next)) setTorchState(next ? "on" : "off");
  };

  return (
    <>
      {supported ? (
        <Button
          ref={openerRef}
          type="button"
          variant="outline"
          className="min-h-12 w-full"
          disabled={disabled}
          onClick={() => {
            setProblem(null);
            setOpen(true);
          }}
        >
          <QrCode className="size-5" aria-hidden />
          {label ?? t.scan}
        </Button>
      ) : null}
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {t.problem[problem]}
        </p>
      ) : null}
      {open ? (
        <div role="dialog" aria-modal="true" aria-labelledby="qr-scan-title" className="fixed inset-0 z-50 m-0 flex flex-col bg-black text-white">
          <div className="flex items-center justify-between gap-3 p-3">
            <h2 id="qr-scan-title" className="min-w-0 font-semibold">
              {t.title}
            </h2>
            <Button ref={cancelRef} type="button" variant="secondary" onClick={() => setOpen(false)}>
              <X className="size-5" aria-hidden />
              {t.cancel}
            </Button>
          </div>
          <div className="relative flex-1 overflow-hidden">
            <video ref={videoRef} className="absolute inset-0 size-full object-cover" muted playsInline aria-hidden />
            <div
              aria-hidden
              className="absolute left-1/2 top-1/2 aspect-square w-[70vmin] -translate-x-1/2 -translate-y-1/2 rounded-xl border-4 border-white shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]"
            />
          </div>
          <div className="space-y-3 bg-black p-4">
            <p aria-live="polite" className="text-center text-base">
              {foreign ? t.foreign : t.hint}
            </p>
            <div className="flex gap-3">
              {torch !== "none" ? (
                <Button type="button" variant="secondary" className="min-h-12 flex-1" aria-pressed={torch === "on"} onClick={toggleTorch}>
                  {torch === "on" ? <FlashlightOff className="size-5" aria-hidden /> : <Flashlight className="size-5" aria-hidden />}
                  {torch === "on" ? t.torchOff : t.torchOn}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                className="min-h-12 flex-1"
                onClick={() => {
                  setOpen(false);
                  latest.current.onManual?.("chosen");
                }}
              >
                <Keyboard className="size-5" aria-hidden />
                {t.manual}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
