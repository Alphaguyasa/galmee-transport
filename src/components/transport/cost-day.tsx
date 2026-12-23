"use client";

import { useSyncExternalStore } from "react";
import { addDays, addisToday } from "@/lib/day";

/** Today or yesterday by the phone's clock, so a page kept on the phone since the morning before does not write an old day. */
export function CostDay({ initial, legend, labels }: { initial: string; legend: string; labels: [today: string, yesterday: string] }) {
  const today = useSyncExternalStore(() => () => {}, addisToday, () => initial);
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-6">
        {labels.map((label, i) => (
          <label key={label} className="inline-flex min-h-11 items-center gap-2">
            <input type="radio" name="day" value={i === 0 ? today : addDays(today, -1)} defaultChecked={i === 0} className="size-5 accent-primary" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
