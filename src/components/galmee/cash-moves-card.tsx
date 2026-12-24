"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BirrInput } from "@/components/galmee/birr-input";
import {
  EXPENSE_CATEGORIES, LATE_DAYS, MOVE_KINDS, MOVE_METHODS, mayStrikeOut, moveStrings, readMove, type CashMove, type MoveInput, type MoveKind, type MoveProblem, type MoveResult,
} from "@/lib/galmee/cash-moves";
import { formatEthDay, shiftDay, type EthLang } from "@/lib/galmee/eth-calendar";

const selectClass = "h-12 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/**
 * Galmee kit: write down money that left or entered the drawer without a sale. `onRecord` is the app's server action
 * (it calls `cash_move_record`). Staff are offered expenses and change put in; owner and manager all four.
 */
export function CashMoveForm({ lang, today, manager, onRecord }: { lang: EthLang; today: string; manager: boolean; onRecord: (move: MoveInput) => Promise<MoveResult> }) {
  const s = moveStrings(lang);
  const id = useId();
  const [kind, setKind] = useState<MoveKind>("expense");
  const [problem, setProblem] = useState<MoveProblem | null>(null);
  const [saved, setSaved] = useState(false);
  // The same reference until it is saved, so pressing again after a lost answer writes it down once.
  const [clientRef, setClientRef] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const kinds = manager ? MOVE_KINDS : (["expense", "float"] as const);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const ref = clientRef ?? crypto.randomUUID();
    setClientRef(ref);
    setSaved(false);
    const read = readMove({ ...Object.fromEntries(new FormData(e.currentTarget)), clientRef: ref });
    if (!read.ok) return setProblem(read.problem);
    setProblem(null);
    start(async () => {
      const r = await onRecord(read.move).catch((): MoveResult => ({ ok: false, problem: "generic" }));
      if (!r.ok) return setProblem(r.problem);
      setClientRef(null);
      setSaved(true);
      setRound((n) => n + 1); // an empty form for the next one
    });
  }

  return (
    <form key={round} onSubmit={submit} className="grid grid-cols-1 gap-3 rounded-md border bg-card p-4" aria-describedby={`${id}-status`}>
      <div className="grid grid-cols-1 gap-2">
        <Label htmlFor={`${id}-kind`}>{s.what}</Label>
        <select id={`${id}-kind`} name="kind" value={kind} onChange={(e) => setKind(e.target.value as MoveKind)} className={selectClass}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {s.kind[k]}
            </option>
          ))}
        </select>
      </div>
      {kind === "expense" ? (
        <div className="grid grid-cols-1 gap-2">
          <Label htmlFor={`${id}-category`}>{s.category}</Label>
          <select id={`${id}-category`} name="category" className={selectClass}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {s.categories[c]}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-2">
        <Label htmlFor={`${id}-amount`}>{s.amount}</Label>
        <BirrInput id={`${id}-amount`} name="amount" unitLabel={s.unit} required aria-invalid={problem === "amount" || undefined} />
      </div>
      {kind === "expense" ? (
        <div className="grid grid-cols-1 gap-2">
          <Label htmlFor={`${id}-method`}>{s.method}</Label>
          <select id={`${id}-method`} name="method" className={selectClass}>
            {MOVE_METHODS.map((m) => (
              <option key={m} value={m}>
                {s.methods[m]}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-2">
        <Label htmlFor={`${id}-note`}>{s.note}</Label>
        <Input id={`${id}-note`} name="note" maxLength={200} placeholder={s.noteFor[kind]} autoComplete="off" aria-invalid={problem === "note" || undefined} />
      </div>
      <div className="grid grid-cols-1 gap-2">
        <Label htmlFor={`${id}-day`}>{s.day}</Label>
        <select id={`${id}-day`} name="day" defaultValue={today} className={selectClass}>
          {Array.from({ length: LATE_DAYS + 1 }, (_, i) => shiftDay(today, -i)).map((d, i) => (
            <option key={d} value={d}>
              {i === 0 ? `${s.today}, ` : ""}
              {formatEthDay(d, lang, false)}
            </option>
          ))}
        </select>
      </div>
      <div id={`${id}-status`}>
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {s.problem[problem]}
          </p>
        ) : null}
        <p role="status" className="text-sm font-semibold empty:hidden">{saved && !problem ? s.saved : null}</p>
      </div>
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {s.save}
      </Button>
    </form>
  );
}

/** The moves written down, newest first, each with who and why; a wrong one is struck out, never erased. */
export function CashMoveList({
  lang,
  today,
  userId,
  manager,
  moves,
  birr,
  onStrikeOut,
}: {
  lang: EthLang;
  today: string;
  userId: string;
  manager: boolean;
  moves: readonly CashMove[];
  /** Amounts already written out, by move id (a function cannot come from the server). */
  birr: Readonly<Record<string, string>>;
  onStrikeOut: (id: string, reason: string) => Promise<MoveResult>;
}) {
  const s = moveStrings(lang);
  if (moves.length === 0) return <p className="text-muted-foreground">{s.empty}</p>;
  return (
    <ul className="divide-y rounded-md border bg-card">
      {moves.map((m) => (
        <li key={m.id} className="grid grid-cols-1 gap-1 p-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className={`min-w-0 font-semibold break-words ${m.struckOut !== null ? "line-through" : ""}`}>{m.category ? s.categories[m.category] : s.kind[m.kind]}</span>
            <span className={`num shrink-0 font-bold ${m.struckOut !== null ? "text-muted-foreground line-through" : m.kind === "float" ? "text-money-in" : ""}`}>
              {m.kind === "float" ? "+" : "−"}
              {birr[m.id]}
            </span>
          </div>
          {m.note ? <p className="text-sm break-words">{m.note}</p> : null}
          <p className="text-sm break-words text-muted-foreground">
            {[m.day === today ? s.today : formatEthDay(m.day, lang, false), m.method !== "cash" && m.method in s.methods ? s.methods[m.method as keyof typeof s.methods] : null, m.byName].filter(Boolean).join(" · ")}
          </p>
          {m.struckOut !== null ? <p className="text-sm break-words">{s.struck(m.struckOut)}</p> : null}
          {mayStrikeOut(m, { userId, manager, today }) ? <StrikeOut lang={lang} move={m} onStrikeOut={onStrikeOut} /> : null}
        </li>
      ))}
    </ul>
  );
}

function StrikeOut({ lang, move, onStrikeOut }: { lang: EthLang; move: CashMove; onStrikeOut: (id: string, reason: string) => Promise<MoveResult> }) {
  const s = moveStrings(lang);
  const id = useId();
  const [problem, setProblem] = useState<MoveProblem | null>(null);
  const [pending, start] = useTransition();
  return (
    <details>
      <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm underline underline-offset-4">{s.strike}</summary>
      <form
        className="grid grid-cols-1 gap-2 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          const reason = String(new FormData(e.currentTarget).get("reason") ?? "").trim();
          if (reason.length < 2) return setProblem("reason");
          setProblem(null);
          start(async () => {
            const r = await onStrikeOut(move.id, reason).catch((): MoveResult => ({ ok: false, problem: "generic" }));
            if (!r.ok) setProblem(r.problem);
          });
        }}
      >
        <Label htmlFor={`${id}-reason`}>{s.strikeWhy}</Label>
        <Input id={`${id}-reason`} name="reason" maxLength={200} autoComplete="off" aria-invalid={problem === "reason" || undefined} />
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {s.problem[problem]}
          </p>
        ) : null}
        <Button type="submit" variant="outline" disabled={pending} aria-busy={pending} className="min-h-12">
          {s.strikeConfirm}
        </Button>
      </form>
    </details>
  );
}
