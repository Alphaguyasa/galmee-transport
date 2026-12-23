import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A record that does not exist, inside the app: the shell (with its own main) stays around it. */
export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <div className="grid max-w-sm justify-items-start gap-4">
      <h1 className="text-[1.5625rem] leading-tight font-bold">{t("notFoundTitle")}</h1>
      <p>{t("notFoundBody")}</p>
      <Link href="/" className={cn(buttonVariants({ size: "lg" }))}>
        {t("notFoundHome")}
      </Link>
    </div>
  );
}
