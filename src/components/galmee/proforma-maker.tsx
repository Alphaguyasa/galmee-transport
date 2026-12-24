"use client";

import { useCallback, useId, useMemo, useState, useSyncExternalStore } from "react";
import { FilePlus2, Plus, Printer, Trash2 } from "lucide-react";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shareAmount } from "@/lib/galmee/balance-share";
import { formatEthDay, shiftDay, type EthLang } from "@/lib/galmee/eth-calendar";
import { countedLines, currentProforma, emptyLine, findPrices, LIST_PRICES, MAX_LINES, nextProforma, proformaStrings, proformaText, proformaTotals, quantityText, readProforma, VALID_DAYS, VAT_WAYS, type KnownPrice, type Proforma, type ProformaLine } from "@/lib/galmee/proforma";
import { cn } from "@/lib/utils";

const CHANGED = "galmee:proforma";
const LANG_NAMES: Record<EthLang, string> = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" };
/** Used only when the browser refuses storage: the paper lasts until the page is closed. */
const memory = new Map<string, string>();

const field = "h-12 w-full rounded-md border border-input bg-card px-3 text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";
const chip = (on: boolean) => cn("inline-flex min-h-12 items-center rounded-md border px-3 text-sm", on ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card");

/** A long price list is looked up by typing: a wheel of a thousand names is no use on a phone. */
function PriceSearch({ s, prices, onPick }: { s: ReturnType<typeof proformaStrings>; prices: KnownPrice[]; onPick: (price: KnownPrice) => void }) {
  const [typed, setTyped] = useState("");
  const { found, more } = useMemo(() => findPrices(prices, typed), [prices, typed]);
  return (
    <div className="grid content-start gap-2 sm:order-first sm:col-span-2">
      <label className="grid gap-1.5 text-sm font-medium">
        {s.known}
        <Input type="search" value={typed} maxLength={80} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
      </label>
      {found.length > 0 ? (
        <ul className="divide-y rounded-md border bg-card">
          {found.map((k, i) => (
            <li key={i}>
              <button
                type="button"
                className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset"
                onClick={() => {
                  onPick(k);
                  setTyped("");
                }}
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{k.name}</span>
                <span className="num shrink-0 font-semibold">{shareAmount(k.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {typed.trim() && found.length === 0 ? s.noPrice : more > 0 ? s.morePrices(more) : ""}
      </p>
    </div>
  );
}

/**
 * Fill in a price offer and print it on A4. Everything stays on this phone, kept under `scope`, so a closed page loses
 * nothing. `start` is what an empty page begins with; `prices` are the business's own prices, offered to pick from.
 */
export function ProformaMaker({ lang, scope, today, business, start, prices = [] }: { lang: string; scope: string; today: string; business: { name: string; logoUrl: string | null; contact?: string | null }; start: Proforma; prices?: KnownPrice[] }) {
  const s = proformaStrings(lang);
  const id = useId();
  const storeKey = `galmee_proforma:${scope}`;
  const read = useCallback(() => {
    try {
      return localStorage.getItem(storeKey) ?? memory.get(storeKey) ?? null;
    } catch {
      return memory.get(storeKey) ?? null;
    }
  }, [storeKey]);
  const raw = useSyncExternalStore(
    useCallback((onChange) => {
      window.addEventListener(CHANGED, onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener(CHANGED, onChange);
        window.removeEventListener("storage", onChange);
      };
    }, []),
    read,
    () => null,
  );
  const p = useMemo(() => currentProforma(readProforma(raw), start), [raw, start]);

  function keep(next: Proforma) {
    const value = JSON.stringify(next);
    memory.set(storeKey, value);
    try {
      localStorage.setItem(storeKey, value);
    } catch {
      // Private mode or full storage: `memory` has it.
    }
    window.dispatchEvent(new Event(CHANGED));
  }
  const set = (part: Partial<Proforma>) => keep({ ...p, ...part });
  const setLine = (i: number, part: Partial<ProformaLine>) => set({ lines: p.lines.map((l, k) => (k === i ? { ...l, ...part } : l)) });
  const addLine = (line: ProformaLine) => {
    // An untouched line is filled instead of left empty above the new one.
    const lines = p.lines.filter((l) => l.name.trim() || l.price.trim());
    set({ lines: [...lines, line].slice(0, MAX_LINES) });
  };

  const { lines, open } = countedLines(p.lines);
  const sums = proformaTotals(lines, p.vat);
  const until = shiftDay(today, p.validDays);
  const w = proformaStrings(p.lang);
  const cell = "border border-foreground/60 px-2 py-1.5";

  return (
    <div className="grid grid-cols-1 gap-6">
      <form className="grid gap-4 print:hidden" onSubmit={(e) => e.preventDefault()}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">
            {s.customer}
            <Input value={p.customer} maxLength={200} autoComplete="off" onChange={(e) => set({ customer: e.target.value })} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {s.about}
            <Input value={p.about} maxLength={200} autoComplete="off" placeholder={s.aboutHint} onChange={(e) => set({ about: e.target.value })} />
          </label>
        </div>
        <fieldset className="grid gap-3">
          <legend className="pb-2 font-semibold">{s.items}</legend>
          {p.lines.map((l, i) => {
            const total = countedLines([l]).lines[0]?.total;
            return (
              <fieldset key={i} className="grid gap-3 rounded-md border bg-card p-3">
                <legend className="sr-only">{s.line(i + 1)}</legend>
                <label className="grid gap-1.5 text-sm font-medium">
                  {s.item}
                  <Input value={l.name} maxLength={200} autoComplete="off" onChange={(e) => setLine(i, { name: e.target.value })} />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1.5 text-sm font-medium">
                    {s.qty}
                    <Input value={l.qty} inputMode="decimal" maxLength={20} autoComplete="off" className="num" onChange={(e) => setLine(i, { qty: e.target.value })} />
                  </label>
                  <label className="grid gap-1.5 text-sm font-medium">
                    {s.price}
                    <Input value={l.price} inputMode="decimal" maxLength={20} autoComplete="off" className="num" onChange={(e) => setLine(i, { price: e.target.value })} />
                  </label>
                </div>
                <div className="flex min-h-11 items-center justify-between gap-2">
                  <p className="num text-sm">
                    {s.total}: <span className="font-semibold">{total === undefined ? "–" : shareAmount(total)}</span>
                  </p>
                  {p.lines.length > 1 ? (
                    <Button type="button" variant="ghost" size="icon" aria-label={s.remove(i + 1)} onClick={() => set({ lines: p.lines.filter((_, k) => k !== i) })}>
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
              </fieldset>
            );
          })}
          {p.lines.length < MAX_LINES ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Button type="button" variant="outline" size="lg" onClick={() => set({ lines: [...p.lines, emptyLine()] })}>
                <Plus aria-hidden />
                {s.add}
              </Button>
              {prices.length > LIST_PRICES ? <PriceSearch s={s} prices={prices} onPick={(k) => addLine({ name: k.name, qty: "1", price: String(k.price) })} /> : prices.length > 0 ? (
                <select
                  aria-label={s.known}
                  className={field}
                  value=""
                  onChange={(e) => {
                    const known = prices[Number(e.target.value)];
                    if (known) addLine({ name: known.name, qty: "1", price: String(known.price) });
                  }}
                >
                  <option value="">{s.known}</option>
                  {prices.map((k, i) => (
                    <option key={i} value={i}>
                      {k.name} · {shareAmount(k.price)}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
          ) : null}
        </fieldset>
        <fieldset>
          <legend className="pb-2 text-sm font-medium">{s.vat}</legend>
          <div className="flex flex-wrap gap-2">
            {VAT_WAYS.map((v) => (
              <button key={v} type="button" aria-pressed={p.vat === v} className={chip(p.vat === v)} onClick={() => set({ vat: v })}>
                {s[v]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="pb-2 text-sm font-medium">{s.valid}</legend>
          <div className="flex flex-wrap gap-2">
            {VALID_DAYS.map((d) => (
              <button key={d} type="button" aria-pressed={p.validDays === d} className={chip(p.validDays === d)} onClick={() => set({ validDays: d })}>
                {s.days(d)}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">
            {s.number}
            <Input value={p.number} maxLength={40} autoComplete="off" className="num" onChange={(e) => set({ number: e.target.value })} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {s.tin}
            <Input value={p.tin} maxLength={40} inputMode="numeric" autoComplete="off" className="num" onChange={(e) => set({ tin: e.target.value })} />
          </label>
        </div>
        <label htmlFor={`${id}-note`} className="grid gap-1.5 text-sm font-medium">
          {s.note}
          <textarea id={`${id}-note`} value={p.note} maxLength={1000} rows={3} placeholder={s.noteHint} className={cn(field, "h-auto py-2")} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <fieldset>
          <legend className="pb-2 text-sm font-medium">{s.language}</legend>
          <div className="flex flex-wrap gap-2">
            {(["am", "om", "en"] as const).map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={p.lang === l} className={chip(p.lang === l)} onClick={() => set({ lang: l })}>
                {LANG_NAMES[l]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-2">
          <p role="status" className="text-sm font-semibold text-warn empty:hidden">
            {lines.length === 0 ? s.empty : open > 0 ? s.open(open) : ""}
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Button type="button" size="lg" className="h-auto min-h-12 whitespace-normal" disabled={lines.length === 0} onClick={() => window.print()}>
              <Printer aria-hidden />
              {s.print}
            </Button>
            {lines.length > 0 ? <ShareTextButton lang={lang} label={s.share} text={proformaText(p, business.name, today, until)} /> : null}
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-auto min-h-12 whitespace-normal"
              onClick={() => {
                if (window.confirm(s.freshSure)) keep({ ...nextProforma(p, today), source: start.source });
              }}
            >
              <FilePlus2 aria-hidden />
              {s.fresh}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">{s.kept}</p>
        </div>
      </form>

      {lines.length > 0 ? (
        <article lang={p.lang} aria-label={w.paper} className="galmee-proforma grid grid-cols-1 gap-4 rounded-md border bg-white p-4 text-black print:border-0 print:p-0">
          <header className="flex items-start justify-between gap-4">
            <div className="grid min-w-0 gap-0.5">
              {business.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- the business's own logo, any size, also on paper
                <img src={business.logoUrl} alt="" className="mb-1 h-14 w-auto max-w-40 justify-self-start object-contain" />
              ) : null}
              <p className="text-lg font-bold break-words">{business.name}</p>
              {business.contact ? <p className="text-sm break-words">{business.contact}</p> : null}
              {p.tin.trim() ? <p className="num text-sm">TIN: {p.tin.trim()}</p> : null}
            </div>
            <div className="grid shrink-0 justify-items-end gap-0.5 text-right">
              <h2 className="text-lg font-bold tracking-wide">{w.paper}</h2>
              <p className="num text-sm">{p.number}</p>
              <p className="num text-sm">{formatEthDay(today, p.lang, false)}</p>
            </div>
          </header>
          {p.customer.trim() ? (
            <p className="break-words">
              <span className="font-semibold">{w.to}:</span> {p.customer.trim()}
            </p>
          ) : null}
          {p.about.trim() ? <p className="break-words">{p.about.trim()}</p> : null}
          <div role="region" aria-label={w.items} tabIndex={0} className="relative overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th scope="col" className={cn(cell, "text-left")}>{w.item}</th>
                  <th scope="col" className={cn(cell, "text-right")}>{w.qty}</th>
                  <th scope="col" className={cn(cell, "text-right")}>{w.price}</th>
                  <th scope="col" className={cn(cell, "text-right")}>{w.total}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} className="break-inside-avoid">
                    <th scope="row" className={cn(cell, "text-left font-medium [overflow-wrap:anywhere]")}>{l.name}</th>
                    <td className={cn(cell, "num text-right")}>{quantityText(l.qty)}</td>
                    <td className={cn(cell, "num text-right whitespace-nowrap")}>{shareAmount(l.price)}</td>
                    <td className={cn(cell, "num text-right whitespace-nowrap")}>{shareAmount(l.total)}</td>
                  </tr>
                ))}
                {(p.vat === "none" ? [] : [[w.net, sums.net] as const, [w.vatLine, sums.vat] as const]).map(([label, n]) => (
                  <tr key={label} className="break-inside-avoid">
                    <th scope="row" colSpan={3} className={cn(cell, "text-right font-medium")}>{label}</th>
                    <td className={cn(cell, "num text-right whitespace-nowrap")}>{shareAmount(n)}</td>
                  </tr>
                ))}
                <tr className="break-inside-avoid">
                  <th scope="row" colSpan={3} className={cn(cell, "text-right font-bold")}>{w.all}</th>
                  <td className={cn(cell, "num text-right font-bold whitespace-nowrap")}>{shareAmount(sums.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {p.note.trim() ? <p className="text-sm break-words whitespace-pre-line">{p.note.trim()}</p> : null}
          <p className="num text-sm">
            {w.validUntil}: {formatEthDay(until, p.lang, false)}
          </p>
          <div className="grid break-inside-avoid gap-6 pt-10">
            <p className="w-2/3 max-w-72 border-t border-black pt-1 text-sm">{w.signed}</p>
            <p className="text-xs">{w.not}</p>
          </div>
        </article>
      ) : null}
    </div>
  );
}
