/**
 * Money that leaves or enters the drawer without a sale (core table `cash_moves`, functions `cash_move_record` and
 * `cash_move_void`): expenses, what the owner took, what went to the bank, change put in. With it the evening count
 * can say what should be in the drawer.
 *
 * Self-contained on purpose: other Galmee apps copy src/lib/galmee unchanged. The form and the list are
 * `src/components/galmee/cash-moves-card.tsx`.
 */
import { typedNumber } from "./typed-number";
export const MOVE_KINDS = ["expense", "owner", "bank", "float"] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];
export const EXPENSE_CATEGORIES = ["supplies", "transport", "food", "utilities", "wages", "rent", "repairs", "tax", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const MOVE_METHODS = ["cash", "telebirr", "cbe_birr", "bank"] as const;
export type MoveMethod = (typeof MOVE_METHODS)[number];
/** A move may be written down this many days late (the database checks it again). */
export const LATE_DAYS = 7;

export type CashMove = {
  id: string;
  /** Business day, 'YYYY-MM-DD'. */
  day: string;
  kind: MoveKind;
  category: ExpenseCategory | null;
  amount: number;
  method: string;
  note: string | null;
  at: string;
  byId: string | null;
  byName: string | null;
  /** Why it was struck out; null while it counts. */
  struckOut: string | null;
};

export type CashMoveRow = {
  id: string; business_date: string; kind: string; category: string | null; amount: number | string; method: string; note: string | null;
  created_at: string; created_by: string | null; created_by_name: string | null; voided_at: string | null; void_reason: string | null;
};
/** The columns `toMoves` needs. */
export const CASH_MOVE_COLUMNS = "id, business_date, kind, category, amount, method, note, created_at, created_by, created_by_name, voided_at, void_reason";

const has = <T extends string>(list: readonly T[], v: string | null): v is T => (list as readonly (string | null)[]).includes(v);

/** Database rows to moves; a kind this version does not know is left out rather than counted the wrong way. */
export function toMoves(rows: readonly CashMoveRow[]): CashMove[] {
  return rows.flatMap((r) =>
    has(MOVE_KINDS, r.kind)
      ? [{
          id: r.id, day: r.business_date, kind: r.kind, category: r.kind === "expense" ? (has(EXPENSE_CATEGORIES, r.category) ? r.category : "other") : null,
          amount: Number(r.amount), method: r.method, note: r.note, at: r.created_at, byId: r.created_by, byName: r.created_by_name,
          struckOut: r.voided_at ? (r.void_reason ?? "") : null,
        }]
      : [],
  );
}

export type MoveTotals = {
  /** Cash that left the drawer, whatever for. */
  cashOut: number;
  /** Cash put into it. */
  cashIn: number;
  /** All expenses, however they were paid. */
  expenses: number;
  owner: number;
  bank: number;
  /** Moves that count. */
  count: number;
};

const cents = (n: number) => Math.round(n * 100);

/** Added up in cents. What was struck out does not count; only cash touches the drawer. */
export function moveTotals(moves: readonly CashMove[]): MoveTotals {
  const t = { cashOut: 0, cashIn: 0, expenses: 0, owner: 0, bank: 0, count: 0 };
  for (const m of moves) {
    if (m.struckOut !== null) continue;
    const c = cents(m.amount);
    t.count += 1;
    if (m.method === "cash") t[m.kind === "float" ? "cashIn" : "cashOut"] += c;
    if (m.kind === "expense") t.expenses += c;
    if (m.kind === "owner") t.owner += c;
    if (m.kind === "bank") t.bank += c;
  }
  return { cashOut: t.cashOut / 100, cashIn: t.cashIn / 100, expenses: t.expenses / 100, owner: t.owner / 100, bank: t.bank / 100, count: t.count };
}

/** Cash each person put in or gave out, by their id: it went through their hands, not only through the drawer. */
export function movesByPerson(moves: readonly CashMove[]): Map<string, Pick<MoveTotals, "cashIn" | "cashOut">> {
  const people = new Map<string, CashMove[]>();
  for (const m of moves) if (m.byId && m.struckOut === null && m.method === "cash") people.set(m.byId, [...(people.get(m.byId) ?? []), m]);
  return new Map([...people].map(([id, own]) => [id, moveTotals(own)]));
}

/** What should be in the drawer: the cash taken in, what was put in, less what left. Can be below zero when a move was forgotten. */
export function drawerCash(takenIn: number, moves: Pick<MoveTotals, "cashIn" | "cashOut">): number {
  return (cents(takenIn) + cents(moves.cashIn) - cents(moves.cashOut)) / 100;
}

/** Expenses added up per kind of expense, biggest first. */
export function expensesByCategory(moves: readonly CashMove[]): { category: ExpenseCategory; amount: number; count: number }[] {
  const sums = new Map<ExpenseCategory, { cents: number; count: number }>();
  for (const m of moves) {
    if (m.struckOut !== null || m.kind !== "expense") continue;
    const s = sums.get(m.category ?? "other") ?? { cents: 0, count: 0 };
    sums.set(m.category ?? "other", { cents: s.cents + cents(m.amount), count: s.count + 1 });
  }
  return [...sums].map(([category, s]) => ({ category, amount: s.cents / 100, count: s.count })).sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
}

/** Staff strike out only their own move, and only on its day; owner and manager any. The database says the same. */
export function mayStrikeOut(m: CashMove, who: { userId: string; manager: boolean; today: string }): boolean {
  return m.struckOut === null && (who.manager || (m.byId === who.userId && m.day === who.today));
}

export type MoveInput = { kind: MoveKind; amount: number; category: ExpenseCategory | null; method: MoveMethod; note: string; day: string; clientRef: string };
export type MoveProblem = "amount" | "note" | "reason" | "day" | "not_allowed" | "locked" | "gone" | "generic";
export type MoveResult = { ok: true } | { ok: false; problem: MoveProblem };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checks what a form or a server action got. Amounts may be typed with commas. */
export function readMove(raw: Record<string, unknown>): { ok: true; move: MoveInput } | { ok: false; problem: MoveProblem } {
  const text = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).trim() : "");
  const kind = text("kind");
  const category = text("category");
  const method = text("method") || "cash";
  const amount = typedNumber(text("amount")) ?? NaN;
  const note = text("note").replace(/\s+/g, " ");
  if (!has(MOVE_KINDS, kind) || !has(MOVE_METHODS, method) || !UUID.test(text("clientRef"))) return { ok: false, problem: "generic" };
  if (!(amount > 0 && amount <= 100_000_000)) return { ok: false, problem: "amount" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text("day"))) return { ok: false, problem: "day" };
  if (kind === "expense" && !has(EXPENSE_CATEGORIES, category)) return { ok: false, problem: "generic" };
  if (note.length === 1 || note.length > 200 || (kind === "expense" && category === "other" && note === "")) return { ok: false, problem: "note" };
  return { ok: true, move: { kind, amount, category: kind === "expense" ? (category as ExpenseCategory) : null, method, note, day: text("day"), clientRef: text("clientRef") } };
}

/** Database error -> what to tell the person. */
export function moveProblem(message: string | null | undefined): MoveProblem {
  const m = message ?? "";
  if (/\b(locked|paused)\b/.test(m)) return "locked";
  if (/not_allowed|too_late/.test(m)) return "not_allowed";
  if (m.includes("bad_amount")) return "amount";
  if (/note_required|bad_note/.test(m)) return "note";
  if (m.includes("reason_required")) return "reason";
  if (m.includes("day_out_of_range")) return "day";
  if (/move_not_found|already_voided/.test(m)) return "gone";
  return "generic";
}

export type MoveStrings = {
  title: string;
  hint: string;
  link: string;
  what: string;
  kind: Record<MoveKind, string>;
  category: string;
  categories: Record<ExpenseCategory, string>;
  amount: string;
  unit: string;
  method: string;
  methods: Record<MoveMethod, string>;
  note: string;
  noteFor: Record<MoveKind, string>;
  day: string;
  today: string;
  save: string;
  saved: string;
  list: string;
  empty: string;
  strike: string;
  strikeWhy: string;
  strikeConfirm: string;
  struck: (reason: string) => string;
  drawer: string;
  drawerHow: (taken: string, putIn: string, out: string) => string;
  drawerMinus: string;
  by: string;
  why: string;
  month: string;
  monthNone: string;
  total: string;
  problem: Record<MoveProblem, string>;
};

export const MOVE_STRINGS: Record<"am" | "om" | "en", MoveStrings> = {
  en: {
    title: "Money out of the drawer",
    hint: "Write it down when it happens, so the evening count is right.",
    link: "Money out of the drawer",
    what: "What happened?",
    kind: { expense: "Paid for something", owner: "The owner took it", bank: "Brought to the bank", float: "Put into the drawer" },
    category: "What for?",
    categories: { supplies: "Supplies", transport: "Transport", food: "Food and tea", utilities: "Light, water, phone", wages: "Wages", rent: "Rent", repairs: "Repairs", tax: "Tax and licence", other: "Something else" },
    amount: "Amount",
    unit: "ETB",
    method: "Paid with",
    methods: { cash: "Cash", telebirr: "Telebirr", cbe_birr: "CBE Birr", bank: "Bank" },
    note: "Note",
    noteFor: { expense: "Cleaning things, from Abebe's shop", owner: "For the family", bank: "Slip number", float: "Change for the morning" },
    day: "Day",
    today: "Today",
    save: "Write it down",
    saved: "Written down.",
    list: "The last 7 days",
    empty: "Nothing written down yet.",
    strike: "Wrong?",
    strikeWhy: "What is wrong with it?",
    strikeConfirm: "Strike it out",
    struck: (r) => `Struck out: ${r}`,
    drawer: "Should be in the drawer",
    drawerHow: (taken, putIn, out) => `${taken} taken in + ${putIn} put in − ${out} out`,
    drawerMinus: "More left the drawer than came in. Was change from the day before not written down?",
    by: "Written down by",
    why: "Struck out because",
    month: "Expenses this month",
    monthNone: "No expense this month yet.",
    total: "Total",
    problem: {
      amount: "Write an amount above zero.",
      note: "Write a few words about what it was.",
      reason: "Write what is wrong with it.",
      day: "Only today or the last 7 days.",
      not_allowed: "Only the owner or a manager can do this.",
      locked: "The app is read-only until the subscription is paid.",
      gone: "This was changed in the meantime. Refresh the page.",
      generic: "It was not saved. Check your connection and try again.",
    },
  },
  am: {
    title: "ከመሳቢያው የወጣ ገንዘብ",
    hint: "የማታው ቆጠራ ትክክል እንዲሆን ሲሆን ወዲያው ይጻፉት።",
    link: "ከመሳቢያው የወጣ ገንዘብ",
    what: "ምን ሆነ?",
    kind: { expense: "ለአንድ ነገር ተከፈለ", owner: "ባለቤቱ ወሰደ", bank: "ወደ ባንክ ገባ", float: "ወደ መሳቢያው ገባ" },
    category: "ለምን?",
    categories: { supplies: "ዕቃዎች", transport: "ትራንስፖርት", food: "ምግብና ሻይ", utilities: "መብራት፣ ውሃ፣ ስልክ", wages: "ደመወዝ", rent: "ኪራይ", repairs: "ጥገና", tax: "ግብርና ፈቃድ", other: "ሌላ" },
    amount: "መጠን",
    unit: "ብር",
    method: "የተከፈለበት",
    methods: { cash: "ጥሬ ገንዘብ", telebirr: "ቴሌብር", cbe_birr: "ሲቢኢ ብር", bank: "ባንክ" },
    note: "ማስታወሻ",
    noteFor: { expense: "የጽዳት ዕቃ፣ ከአበበ ሱቅ", owner: "ለቤተሰብ", bank: "የደረሰኝ ቁጥር", float: "ለጠዋት ዝርዝር" },
    day: "ቀን",
    today: "ዛሬ",
    save: "ጻፍ",
    saved: "ተጽፏል።",
    list: "ያለፉት 7 ቀናት",
    empty: "ገና የተጻፈ የለም።",
    strike: "ስህተት ነው?",
    strikeWhy: "ስህተቱ ምንድን ነው?",
    strikeConfirm: "ሰርዝ",
    struck: (r) => `ተሰርዟል፦ ${r}`,
    drawer: "በመሳቢያው ውስጥ መኖር ያለበት",
    drawerHow: (taken, putIn, out) => `${taken} የገባ + ${putIn} የተጨመረ − ${out} የወጣ`,
    drawerMinus: "ከገባው በላይ ወጥቷል። ከትናንት የቀረ ዝርዝር ሳይጻፍ ቀርቷል?",
    by: "የጻፈው",
    why: "የተሰረዘበት ምክንያት",
    month: "የዚህ ወር ወጪዎች",
    monthNone: "በዚህ ወር ገና ወጪ የለም።",
    total: "ድምር",
    problem: {
      amount: "ከዜሮ በላይ የሆነ መጠን ይጻፉ።",
      note: "ምን እንደነበረ በጥቂት ቃላት ይጻፉ።",
      reason: "ስህተቱ ምን እንደሆነ ይጻፉ።",
      day: "ዛሬ ወይም ያለፉት 7 ቀናት ብቻ።",
      not_allowed: "ይህን ማድረግ የሚችለው ባለቤቱ ወይም ሥራ አስኪያጅ ብቻ ነው።",
      locked: "ደንበኝነቱ እስኪከፈል ድረስ መተግበሪያው ለማየት ብቻ ነው።",
      gone: "ይህ በመካከል ተቀይሯል። ገጹን አድሱ።",
      generic: "አልተቀመጠም። ግንኙነትዎን አይተው እንደገና ይሞክሩ።",
    },
  },
  om: {
    title: "Maallaqa sanduuqa keessaa ba'e",
    hint: "Lakkoofsi galgalaa sirrii akka ta'u, yeroo ta'u battaluma barreessi.",
    link: "Maallaqa sanduuqa keessaa ba'e",
    what: "Maaltu ta'e?",
    kind: { expense: "Waan tokkoof kaffalame", owner: "Abbaan qabeenyaa fudhate", bank: "Gara baankii geeffame", float: "Sanduuqatti dabalame" },
    category: "Maaliif?",
    categories: { supplies: "Meeshaalee", transport: "Geejjiba", food: "Nyaataa fi shaayii", utilities: "Ibsaa, bishaan, bilbila", wages: "Miindaa", rent: "Kiraa", repairs: "Suphaa", tax: "Gibiraa fi hayyama", other: "Kan biraa" },
    amount: "Hanga",
    unit: "ETB",
    method: "Kan ittiin kaffalame",
    methods: { cash: "Maallaqa callaa", telebirr: "Telebirr", cbe_birr: "CBE Birr", bank: "Baankii" },
    note: "Yaadannoo",
    noteFor: { expense: "Meeshaa qulqullinaa, suuqii Abbabaa irraa", owner: "Maatiif", bank: "Lakkoofsa nagahee", float: "Diinaaree ganamaaf" },
    day: "Guyyaa",
    today: "Har'a",
    save: "Barreessi",
    saved: "Barreeffameera.",
    list: "Guyyoota 7 darban",
    empty: "Ammaaf wanti barreeffame hin jiru.",
    strike: "Dogoggoraa?",
    strikeWhy: "Dogoggorri isaa maali?",
    strikeConfirm: "Haqi",
    struck: (r) => `Haqameera: ${r}`,
    drawer: "Sanduuqa keessa jiraachuu kan qabu",
    drawerHow: (taken, putIn, out) => `${taken} kan gale + ${putIn} kan dabalame − ${out} kan ba'e`,
    drawerMinus: "Kan gale caalaa ba'eera. Maallaqni kaleessa hafe utuu hin barreeffamin hafee?",
    by: "Kan barreesse",
    why: "Sababa haqameef",
    month: "Baasii ji'a kanaa",
    monthNone: "Ji'a kana ammaaf baasiin hin jiru.",
    total: "Ida'ama",
    problem: {
      amount: "Hanga zeeroo ol ta'e barreessi.",
      note: "Maal akka ta'e jecha muraasaan barreessi.",
      reason: "Dogoggorri isaa maal akka ta'e barreessi.",
      day: "Har'a ykn guyyoota 7 darban qofa.",
      not_allowed: "Kana gochuu kan danda'u abbaa qabeenyaa ykn hogganaa qofa.",
      locked: "Hanga kaffaltiin maamilummaa kaffalamutti appichi ilaaluuf qofa.",
      gone: "Kun gidduutti jijjiirameera. Fuula haaromsi.",
      generic: "Hin olkaa'amne. Walqunnamtii kee ilaaliitii irra deebi'ii yaali.",
    },
  },
};

export function moveStrings(lang: string): MoveStrings {
  return MOVE_STRINGS[lang as keyof typeof MOVE_STRINGS] ?? MOVE_STRINGS.en;
}

/** Every move as one sheet for the owner's Excel copy; what went out is below zero, and what was struck out keeps its reason. */
export function cashMoveSheet(moves: readonly CashMove[], lang: string): { name: string; rows: (string | number | null)[][] } {
  const s = moveStrings(lang);
  return {
    name: s.title.slice(0, 31),
    rows: [
      [s.day, s.what, s.category, s.amount, s.method, s.note, s.by, s.why],
      ...moves.map((m) => [
        m.day, s.kind[m.kind], m.category ? s.categories[m.category] : null, m.kind === "float" ? m.amount : -m.amount,
        m.method in s.methods ? s.methods[m.method as MoveMethod] : m.method, m.note, m.byName, m.struckOut,
      ]),
    ],
  };
}
