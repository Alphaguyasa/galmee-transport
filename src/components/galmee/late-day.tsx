import { Clock } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dayStartUtc, shiftDay, type EthLang } from "@/lib/galmee/eth-calendar";
import { lateClock, lateDay, lateDayStrings, lateMoment, type LateEntry, type LateRow } from "@/lib/galmee/late-day";
import { createClient } from "@/lib/supabase/server";

const MOST = 200;
const SHOWN = 20;

/** Reads the entries that reached the server on a later day than they were taken. None while the database does not keep them yet. */
async function readLate(day: string): Promise<{ rows: LateRow[]; names: Map<string, string> }> {
  const db = (await createClient()) as unknown as SupabaseClient;
  const [from, to] = [dayStartUtc(day), dayStartUtc(shiftDay(day, 1))];
  const cols = "ref_table, client_ref, amount, taken_at, arrived_at, on_taken_day, reason, user_id";
  const [taken, arrived] = await Promise.all([
    db.from("late_entries").select(cols).eq("on_taken_day", true).gte("taken_at", from).lt("taken_at", to).order("taken_at").limit(MOST),
    db.from("late_entries").select(cols).eq("on_taken_day", false).gte("arrived_at", from).lt("arrived_at", to).order("taken_at").limit(MOST),
  ]);
  // An addition to the screen: when it cannot be read, the money of the day is still shown.
  const rows = [...((taken.data ?? []) as LateRow[]), ...((arrived.data ?? []) as LateRow[])];
  const ids = [...new Set(rows.flatMap((r) => (r.user_id ? [r.user_id] : [])))];
  const people = ids.length > 0 ? ((await db.from("profiles").select("user_id, full_name").in("user_id", ids)).data ?? []) : [];
  return { rows, names: new Map(people.map((p) => [p.user_id as string, p.full_name as string])) };
}

/**
 * On an end-of-day screen: money of this day that was sent on a later one, and money of an earlier day that counts here
 * because that day was closed. Owners and managers see everybody's, staff their own (the database decides).
 */
export async function LateDay({ lang, day, birr }: { lang: EthLang; day: string; birr: (n: number) => string }) {
  const { rows, names } = await readLate(day);
  const { cameLater, fromEarlier } = lateDay(rows, day);
  if (cameLater.length + fromEarlier.length === 0) return null;
  const s = lateDayStrings(lang);
  const list = (entries: LateEntry[], line: (e: LateEntry) => (string | null | undefined)[]) => (
    <ul className="mt-2 divide-y">
      {entries.slice(0, SHOWN).map((e) => (
        <li key={e.key} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
          <span className="min-w-0 break-words">{[...line(e), e.userId ? names.get(e.userId) : null].filter(Boolean).join(" · ")}</span>
          {e.amount === null ? null : <span className="num shrink-0 font-semibold">{birr(e.amount)}</span>}
        </li>
      ))}
      {entries.length > SHOWN ? <li className="py-1.5 text-sm text-muted-foreground">{s.more(entries.length - SHOWN)}</li> : null}
    </ul>
  );
  const box = "rounded-md border bg-card p-3 md:max-w-md";
  const head = "flex items-center gap-2 font-semibold";
  return (
    <>
      {cameLater.length > 0 ? (
        <section className={box} aria-label={s.cameLater(cameLater.length)}>
          <h2 className={head}>
            <Clock aria-hidden className="size-4 shrink-0" />
            {s.cameLater(cameLater.length)}
          </h2>
          <p className="text-sm text-muted-foreground">{s.cameLaterWhy}</p>
          {list(cameLater, (e) => [lateClock(e.takenAt), s.sent(lateMoment(e.arrivedAt, lang))])}
        </section>
      ) : null}
      {fromEarlier.length > 0 ? (
        <section className={box} aria-label={s.fromEarlier(fromEarlier.length)}>
          <h2 className={head}>
            <Clock aria-hidden className="size-4 shrink-0" />
            {s.fromEarlier(fromEarlier.length)}
          </h2>
          {list(fromEarlier, (e) => [s.taken(lateMoment(e.takenAt, lang)), e.reason ? s.reason[e.reason] : null])}
        </section>
      ) : null}
    </>
  );
}
