"use client";

import { useOptimistic, useTransition } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { steadily } from "@/lib/galmee/steady";
import { THEMES, themeStrings, type Theme } from "@/lib/galmee/theme";
import { cn } from "@/lib/utils";

const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

/**
 * Light · Dark · Phone. The page repaints from the server once the cookie is saved; the pressed button moves
 * at once. `onChange` is the kit's `setTheme` server action (passed in so tests can render it).
 */
export function ThemeChoice({
  value,
  lang,
  onChange,
  className,
}: {
  value: Theme;
  lang: string;
  onChange: (theme: Theme) => Promise<void>;
  className?: string;
}) {
  const s = themeStrings(lang);
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(value);

  return (
    <div role="group" aria-label={s.label} className={cn("grid gap-1", className)}>
      <span aria-hidden className="text-sm text-muted-foreground">
        {s.label}
      </span>
      <div className="inline-flex rounded-md border p-0.5">
        {THEMES.map((theme) => {
          const Icon = ICONS[theme];
          return (
            <button
              key={theme}
              type="button"
              aria-pressed={shown === theme}
              title={theme === "system" ? s.systemHint : undefined}
              disabled={pending}
              onClick={() =>
                startTransition(
                  steadily(async () => {
                    setShown(theme);
                    await onChange(theme);
                  }),
                )
              }
              className={cn(
                "flex h-11 min-w-12 flex-1 items-center justify-center gap-1.5 rounded px-2 text-sm",
                shown === theme ? "bg-primary font-bold text-primary-foreground" : "text-muted-foreground hover:bg-accent",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {s[theme]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
