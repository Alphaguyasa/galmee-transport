"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { UserX } from "lucide-react";
import { disconnectTelegram } from "@/actions/telegram";
import { StatusBadge } from "@/components/galmee/status-badge";
import { Button } from "@/components/ui/button";

export type TeamMemberView = {
  userId: string;
  name: string;
  role: string;
  inactive: boolean;
  links: { id: string; kind: "owner" | "staff"; since: string }[];
};

/** Owners and managers: every other person's connected phones, with Disconnect. */
export function TeamTelegram({ team }: { team: TeamMemberView[] }) {
  const t = useTranslations("telegram");
  const tRoles = useTranslations("roles");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function disconnect(id: string) {
    setError(null);
    startTransition(async () => {
      try {
        if (!(await disconnectTelegram(id))) setError(t("errors.generic"));
      } catch {
        setError(t("errors.offline"));
      }
    });
  }

  return (
    <section aria-labelledby="tg-team" className="grid gap-3 rounded-lg border bg-card p-4">
      <div className="grid gap-1">
        <h2 id="tg-team" className="font-semibold">
          {t("teamTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("teamIntro")}</p>
      </div>
      {team.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("teamEmpty")}</p>
      ) : (
        <ul className="grid gap-3">
          {team.map((m) => {
            const name = m.name || t("formerMember");
            return (
              <li key={m.userId} className="grid gap-2 border-t pt-3 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold break-words">{name}</span>
                  {m.inactive ? (
                    <StatusBadge tone="urgent" icon={UserX}>
                      {t("left")}
                    </StatusBadge>
                  ) : m.role && tRoles.has(m.role) ? (
                    <span className="text-sm text-muted-foreground">{tRoles(m.role)}</span>
                  ) : null}
                </div>
                <ul className="grid gap-2">
                  {m.links.map((l) => (
                    <li key={l.id} className="flex min-h-12 flex-wrap items-center justify-between gap-2">
                      <span className="grid text-sm">
                        <span>{t("since", { date: l.since })}</span>
                        <span className="text-muted-foreground">{t(l.kind === "owner" ? "asOwner" : "asStaff")}</span>
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => disconnect(l.id)}
                        disabled={pending}
                        aria-label={t("disconnectFor", { name, date: l.since })}
                      >
                        {t("disconnect")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" aria-live="polite" className={error ? "text-sm font-semibold text-destructive" : "sr-only"}>
        {error}
      </p>
    </section>
  );
}
