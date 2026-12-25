"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ImageOff } from "lucide-react";
import { PhotoCapture, PhotosWaiting, usePhotoJobs } from "@/components/galmee/photo-capture";
import { Button } from "@/components/ui/button";
import { photoPath } from "@/lib/galmee/photo-queue";
import { photoRefusal } from "@/lib/parcel-photo";
import { getPhotoQueue } from "@/lib/photo-store";

/** The photo of a parcel as it was handed in. A new one is kept on the phone first, so a weak line loses none. */
export function ParcelPhoto({
  parcelId,
  tenantId,
  waybillNo,
  hasPhoto,
  url,
  mayTake,
}: {
  parcelId: string;
  tenantId: string;
  waybillNo: number;
  hasPhoto: boolean;
  /** Short-lived link; null when it could not be made. */
  url: string | null;
  mayTake: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("parcelPhoto");
  const router = useRouter();
  const [queue] = useState(() => getPhotoQueue(tenantId));
  const onPhone = usePhotoJobs(queue, parcelId);
  const waiting = onPhone.filter((p) => p.state === "pending").length;
  const refused = onPhone.filter((p) => p.state === "refused");

  const send = () =>
    void queue.sendAll().then(
      ({ sent }) => {
        if (sent.length > 0) router.refresh();
      },
      () => {},
    );

  return (
    <section aria-labelledby="photo-title" className="grid gap-3 md:max-w-md">
      <h2 id="photo-title" className="text-xl font-bold">{t("title")}</h2>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border">
          {/* eslint-disable-next-line @next/next/no-img-element -- private file behind a short-lived link */}
          <img src={url} alt={t("alt", { no: waybillNo })} className="max-h-[60vh] w-full object-contain" />
        </a>
      ) : hasPhoto ? (
        <p className="flex items-center gap-2 rounded-md bg-band p-3 text-sm">
          <ImageOff className="size-5 shrink-0" aria-hidden />
          {t("noLink")}
        </p>
      ) : waiting === 0 ? (
        <p className="text-sm text-muted-foreground">{mayTake ? t("hint") : t("none")}</p>
      ) : null}

      <PhotosWaiting lang={locale} count={waiting} />
      {refused.map((p) => (
        <div key={p.id} role="alert" className="grid gap-2 rounded-md border border-destructive/50 p-3 text-sm">
          <p>{t(`refused.${photoRefusal(p.error)}`)}</p>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
            <Button type="button" variant="outline" className="h-auto min-h-12 whitespace-normal" onClick={() => void queue.retry(p.id).then(send)}>
              {t("sendAgain")}
            </Button>
            <Button type="button" variant="outline" className="h-auto min-h-12 whitespace-normal" onClick={() => void queue.remove(p.id)}>
              {t("forget")}
            </Button>
          </div>
        </div>
      ))}

      {mayTake && waiting === 0 ? (
        <PhotoCapture
          lang={locale}
          label={hasPhoto ? t("replace") : t("take")}
          onPhoto={async (blob) => {
            const id = crypto.randomUUID();
            await queue.add({ id, record: parcelId, path: photoPath(tenantId, parcelId, id), blob });
            send();
          }}
        />
      ) : null}
    </section>
  );
}
