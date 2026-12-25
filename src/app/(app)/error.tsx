"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** `retry` asks the server again; `reset` alone would only draw the same failure once more. */
export default function AppError({ retry }: { error: Error; retry: () => void }) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");
  return (
    <div role="alert" className="grid max-w-md gap-3">
      <p>{t("load")}</p>
      <Button onClick={retry}>{tCommon("retry")}</Button>
    </div>
  );
}
