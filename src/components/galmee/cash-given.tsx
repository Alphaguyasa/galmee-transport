"use client";

import { useId, useState } from "react";
import { BirrInput } from "@/components/galmee/birr-input";
import { Label } from "@/components/ui/label";
import { changeFor, changeStrings, likelyGiven, parseGiven } from "@/lib/galmee/cash-change";

/** What the customer hands over and what goes back. For the eye only: nothing of it is recorded with the sale. */
export function CashGiven({ total, lang, birr }: { total: number; lang: string; birr: (amount: number) => string }) {
  const t = changeStrings(lang);
  const id = useId();
  const [text, setText] = useState("");
  const result = changeFor(total, parseGiven(text));

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{t.given}</Label>
      <div className="flex flex-wrap gap-2">
        {likelyGiven(total).map((sum) => (
          <button
            key={sum}
            type="button"
            aria-pressed={parseGiven(text) === sum}
            onClick={() => setText(String(sum))}
            className="num h-11 min-w-14 rounded-md border px-3 text-sm font-semibold hover:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-pressed:border-primary aria-pressed:bg-accent"
          >
            {sum.toLocaleString("en-US")}
          </button>
        ))}
      </div>
      <BirrInput id={id} unitLabel={t.birr} value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`${id}-back`} />
      <p id={`${id}-back`} aria-live="polite" className="text-sm empty:hidden">
        {result === null ? null : "back" in result ? (
          <span className="flex items-baseline justify-between gap-3">
            <span>{t.back}</span>
            <span className="num text-xl font-bold text-money-in">{birr(result.back)}</span>
          </span>
        ) : (
          <span className="font-semibold text-owed">{t.missing(birr(result.missing))}</span>
        )}
      </p>
    </div>
  );
}
