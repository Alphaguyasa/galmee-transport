"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, CloudOff, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhotoQueueFullError, photoStrings, shrinkToJpeg, type PhotoJob, type PhotoQueue, type ShrinkOutcome } from "@/lib/galmee/photo-queue";

type Problem = "not_an_image" | "too_large" | "full" | "failed";
type Phase = { at: "idle" } | { at: "preparing" } | { at: "look"; blob: Blob; url: string } | { at: "keeping"; blob: Blob; url: string };

/**
 * Takes one photo: the phone's own camera opens, the picture is made small on the phone, the person has a look and
 * keeps it or takes it again. `onPhoto` gets the small JPEG; it should put it in the photo queue (see
 * `src/lib/galmee/photo-queue.ts`), so it is safe with or without a network. While `onPhoto` runs the buttons wait, and
 * if it fails the photo stays on the screen.
 */
export function PhotoCapture({
  lang,
  onPhoto,
  label,
  disabled,
  shrink = shrinkToJpeg,
}: {
  lang: string;
  onPhoto: (photo: Blob) => Promise<void>;
  /** Button text; defaults to "Take photo" in the screen's language. */
  label?: string;
  disabled?: boolean;
  /** Tests pass a stand-in. */
  shrink?: (file: Blob) => Promise<ShrinkOutcome>;
}) {
  const t = photoStrings(lang);
  const [phase, setPhase] = useState<Phase>({ at: "idle" });
  const [problem, setProblem] = useState<Problem | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const url = "url" in phase ? phase.url : undefined;

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  // The camera app took the focus away; bring it to the next thing to press.
  useEffect(() => {
    if (phase.at === "look") keepButton.current?.focus();
  }, [phase.at]);

  function open() {
    setProblem(null);
    if (input.current) input.current.value = ""; // so the same file can be picked twice
    input.current?.click();
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setPhase({ at: "preparing" });
    const r = await shrink(file);
    if (!r.ok) {
      setPhase({ at: "idle" });
      setProblem(r.reason);
      return;
    }
    setPhase({ at: "look", blob: r.blob, url: URL.createObjectURL(r.blob) });
  }

  async function keep() {
    if (phase.at !== "look") return;
    const { blob, url: shown } = phase;
    setProblem(null);
    setPhase({ at: "keeping", blob, url: shown });
    try {
      await onPhoto(blob);
      setPhase({ at: "idle" });
    } catch (e) {
      setProblem(e instanceof PhotoQueueFullError ? "full" : "failed");
      setPhase({ at: "look", blob, url: shown });
    }
  }

  const looking = phase.at === "look" || phase.at === "keeping";
  return (
    <div className="grid min-w-0 gap-2">
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void onFile(e.target.files?.[0])} />
      {looking ? (
        <div className="grid gap-2 rounded-md border bg-card p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL of the photo just taken */}
          <img src={phase.url} alt={t.preview} className="max-h-[50vh] w-full rounded-sm object-contain" />
          <Button ref={keepButton} type="button" size="lg" className="h-auto min-h-12 whitespace-normal" onClick={() => void keep()} disabled={phase.at === "keeping"} aria-busy={phase.at === "keeping"}>
            <CheckCircle2 className="size-5" aria-hidden />
            {t.use}
          </Button>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
            <Button type="button" variant="outline" className="h-auto min-h-12 whitespace-normal" onClick={open} disabled={phase.at === "keeping"}>
              <RotateCcw className="size-5" aria-hidden />
              {t.again}
            </Button>
            <Button type="button" variant="outline" className="h-auto min-h-12 whitespace-normal" onClick={() => setPhase({ at: "idle" })} disabled={phase.at === "keeping"}>
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" className="h-auto min-h-12 whitespace-normal" onClick={open} disabled={disabled || phase.at === "preparing"} aria-busy={phase.at === "preparing"}>
          <Camera className="size-5" aria-hidden />
          {label ?? t.take}
        </Button>
      )}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{phase.at === "preparing" ? t.preparing : null}</p>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {t.problem[problem]}
        </p>
      ) : null}
    </div>
  );
}

/** The photos of one record that are still on this phone, kept up to date with the queue. */
export function usePhotoJobs(queue: PhotoQueue, record: string): PhotoJob[] {
  const [jobs, setJobs] = useState<PhotoJob[]>([]);
  useEffect(() => {
    let live = true;
    const read = () =>
      void queue.list(record).then(
        (list) => {
          if (live) setJobs(list);
        },
        () => {}, // storage switched off (private window): nothing can be waiting
      );
    read();
    const stop = queue.subscribe(read);
    return () => {
      live = false;
      stop();
    };
  }, [queue, record]);
  return jobs;
}

/** "2 photos are on this phone…", or nothing when none wait. */
export function PhotosWaiting({ lang, count }: { lang: string; count: number }) {
  if (count === 0) return null;
  return (
    <p role="status" className="flex items-start gap-2 rounded-md bg-band p-3 text-sm">
      <CloudOff className="mt-0.5 size-4 shrink-0" aria-hidden />
      {photoStrings(lang).waiting(count)}
    </p>
  );
}
