import Link from "next/link";
import { FileWarning } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { paperState, toRenew } from "@/lib/papers";
import { listPapers } from "@/server/dal/papers";

/** On the home screen of owner and manager: papers that ran out or will within a month. A failed read only leaves it out. */
export async function PaperReminder({ today }: { today: string }) {
  const papers = await listPapers().catch(() => null);
  const due = toRenew(papers ?? [], today);
  if (due.length === 0) return null;
  const t = await getTranslations("papers");
  const over = due.filter((p) => paperState(p.expiresOn, today) === "expired").length;
  return (
    <Link href="/papers" className={`flex min-h-12 items-center gap-3 rounded-md border px-3 py-2 ${over > 0 ? "border-urgent/40 bg-urgent/10" : "border-warn/40 bg-warn/10"}`}>
      <FileWarning aria-hidden className={`size-5 shrink-0 ${over > 0 ? "text-urgent" : "text-warn"}`} />
      <span className="grid min-w-0">
        <span className="font-semibold">{over > 0 ? t("remindOver", { count: over }) : t("remindSoon", { count: due.length })}</span>
        <span className="text-sm break-words underline underline-offset-4">{[...new Set(due.map((p) => p.holderName))].slice(0, 3).join(", ")}</span>
      </span>
    </Link>
  );
}
