import { useTranslations } from "next-intl";
import { CheckCircle2, CircleCheckBig, Clock, XCircle } from "lucide-react";
import { StatusBadge } from "@/components/galmee/status-badge";
import type { CharterStatus } from "@/lib/charters";

const LOOK = {
  quote: { tone: "neutral", icon: Clock },
  confirmed: { tone: "sync", icon: CircleCheckBig },
  done: { tone: "ok", icon: CheckCircle2 },
  cancelled: { tone: "urgent", icon: XCircle },
} as const;

export function CharterBadge({ status }: { status: CharterStatus }) {
  const t = useTranslations("charterStatus");
  return (
    <StatusBadge tone={LOOK[status].tone} icon={LOOK[status].icon}>
      {t(status)}
    </StatusBadge>
  );
}
