/**
 * Import routes, buses and drivers from a CSV saved in Excel or Google Sheets. Each row is checked
 * with the same rules as the Setup forms; rows already in Setup (same route, plate or driver) or
 * twice in the file are skipped, so running the same file again adds nothing.
 */

import { parseAmount, parseCsv } from "@/lib/csv";
import { driverSchema, routeSchema, vehicleSchema } from "@/server/validation";

export const IMPORT_KINDS = ["routes", "buses", "drivers"] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const MAX_IMPORT_ROWS = 200;
export const MAX_IMPORT_CHARS = 100_000;

export type RouteRow = { origin: string; destination: string; fare: number };
export type BusRow = { plate: string; name: string; seats: number };
export type DriverRow = { name: string; phone: string };
export type ImportRow = RouteRow | BusRow | DriverRow;

export type ImportProblem = "invalid" | "phone" | "duplicateInFile" | "alreadyThere";

export type ImportPlan<R> = {
  rows: (R & { line: number })[];
  problems: { line: number; problem: ImportProblem }[];
  tooMany: boolean;
};

/** What Setup already has, to skip lines that would add it a second time. */
export type KnownSetup = {
  routes: readonly { origin: string; destination: string }[];
  vehicles: readonly { plate: string }[];
  drivers: readonly { name: string; phone: string | null }[];
};

type Field = { key: string; names: readonly string[] };

const FIELDS: Record<ImportKind, readonly Field[]> = {
  routes: [
    { key: "origin", names: ["origin", "from", "start", "መነሻ", "ከ", "ka'umsa", "irraa"] },
    { key: "destination", names: ["destination", "to", "መድረሻ", "ወደ", "gahumsa", "gara"] },
    { key: "fare", names: ["fare", "price", "ticket price", "ዋጋ", "ታሪፍ", "የትኬት ዋጋ", "gatii", "taarifa"] },
  ],
  buses: [
    { key: "plate", names: ["plate", "plate no", "plate no.", "plate number", "ሰሌዳ", "የሰሌዳ ቁጥር", "taargaa", "lakk. taargaa"] },
    { key: "name", names: ["name", "bus", "bus name", "ስም", "የአውቶቡስ ስም", "maqaa", "maqaa awtobisii"] },
    { key: "seats", names: ["seats", "seat", "capacity", "ወንበር", "ወንበሮች", "teessoo", "baay'ina teessoo"] },
  ],
  drivers: [
    { key: "name", names: ["name", "driver", "driver name", "ስም", "ሾፌር", "የሾፌር ስም", "maqaa", "konkolaachisaa"] },
    { key: "phone", names: ["phone", "phone number", "mobile", "tel", "ስልክ", "ስልክ ቁጥር", "bilbila", "lakk. bilbilaa"] },
  ],
};

/** Fields that must have a column for a header row to count as a header. */
const REQUIRED: Record<ImportKind, readonly string[]> = { routes: ["origin", "destination", "fare"], buses: ["plate", "seats"], drivers: ["name"] };

const headerKey = (h: string) => h.trim().toLowerCase().replace(/\s+/g, " ").replace(/[’`]/g, "'");
const clean = (v: string) => v.trim().replace(/\s+/g, " ");
const textKey = (v: string) => clean(v).toLocaleLowerCase();
export const plateKey = (v: string) => v.toLocaleUpperCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Excel drops the leading 0 of a phone typed as a number (911223344): put it back. */
export function fixPhone(raw: string): string {
  const v = raw.trim().replace(/[\s-]/g, "");
  return /^[79]\d{8}$/.test(v) ? `0${v}` : v;
}

function columnsFor(kind: ImportKind, header: string[]): Record<string, number> | null {
  const norm = header.map(headerKey);
  const cols = Object.fromEntries(FIELDS[kind].map((f) => [f.key, norm.findIndex((h) => f.names.includes(h))]));
  return REQUIRED[kind].every((k) => cols[k] >= 0) ? cols : null;
}

const defaultColumns = (kind: ImportKind) => Object.fromEntries(FIELDS[kind].map((f, i) => [f.key, i]));

export function planSetupImport(kind: "routes", text: string, known: KnownSetup): ImportPlan<RouteRow>;
export function planSetupImport(kind: "buses", text: string, known: KnownSetup): ImportPlan<BusRow>;
export function planSetupImport(kind: "drivers", text: string, known: KnownSetup): ImportPlan<DriverRow>;
export function planSetupImport(kind: ImportKind, text: string, known: KnownSetup): ImportPlan<ImportRow>;
export function planSetupImport(kind: ImportKind, text: string, known: KnownSetup): ImportPlan<ImportRow> {
  const all = parseCsv(text.slice(0, MAX_IMPORT_CHARS));
  const header = all.length > 0 ? columnsFor(kind, all[0]) : null;
  const cols = header ?? defaultColumns(kind);
  const knownKeys = new Set<string>(
    kind === "routes"
      ? known.routes.map((r) => `${textKey(r.origin)}→${textKey(r.destination)}`)
      : kind === "buses"
        ? known.vehicles.map((v) => plateKey(v.plate))
        : known.drivers.map((d) => textKey(d.name)),
  );
  const seen = new Set<string>();
  const rows: ImportPlan<ImportRow>["rows"] = [];
  const problems: ImportPlan<ImportRow>["problems"] = [];
  let tooMany = false;

  for (let i = header ? 1 : 0; i < all.length; i++) {
    const line = i + 1;
    const get = (key: string) => (cols[key] >= 0 ? clean(all[i][cols[key]] ?? "") : "");
    let row: ImportRow | null = null;
    let key = "";
    if (kind === "routes") {
      const fare = parseAmount(get("fare"), null);
      const parsed = routeSchema.safeParse({ origin: get("origin"), destination: get("destination"), fare: fare ?? "x" });
      if (parsed.success) {
        row = parsed.data;
        key = `${textKey(parsed.data.origin)}→${textKey(parsed.data.destination)}`;
      }
    } else if (kind === "buses") {
      const parsed = vehicleSchema.safeParse({ plate: get("plate"), name: get("name"), seats: get("seats") || "x" });
      if (parsed.success) {
        row = parsed.data;
        key = plateKey(parsed.data.plate);
      }
    } else {
      const phone = fixPhone(get("phone"));
      const parsed = driverSchema.safeParse({ name: get("name"), phone });
      if (!parsed.success) {
        problems.push({ line, problem: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "invalid" });
        continue;
      }
      row = parsed.data;
      key = textKey(parsed.data.name);
    }
    if (!row) {
      problems.push({ line, problem: "invalid" });
      continue;
    }
    if (knownKeys.has(key)) {
      problems.push({ line, problem: "alreadyThere" });
      continue;
    }
    if (seen.has(key)) {
      problems.push({ line, problem: "duplicateInFile" });
      continue;
    }
    if (rows.length >= MAX_IMPORT_ROWS) {
      tooMany = true;
      break;
    }
    seen.add(key);
    rows.push({ ...row, line });
  }
  return { rows, problems, tooMany };
}

const TEMPLATE_HEADERS: Record<ImportKind, Record<"am" | "om" | "en", readonly string[]>> = {
  routes: { am: ["መነሻ", "መድረሻ", "ዋጋ"], om: ["ka'umsa", "gahumsa", "gatii"], en: ["origin", "destination", "fare"] },
  buses: { am: ["ሰሌዳ", "ስም", "ወንበሮች"], om: ["taargaa", "maqaa", "teessoo"], en: ["plate", "name", "seats"] },
  drivers: { am: ["ስም", "ስልክ"], om: ["maqaa", "bilbila"], en: ["name", "phone"] },
};
const TEMPLATE_EXAMPLE: Record<ImportKind, readonly string[]> = {
  routes: ["Shashamane", "Hawassa", "120"],
  buses: ["OR 3-12345", "Bus 1", "60"],
  drivers: ["Tolosa Gemechu", "0911223344"],
};

/** A sample file to fill in: header row in the reader's language and one example; BOM so Excel keeps Amharic. */
export function setupImportTemplate(kind: ImportKind, locale: "am" | "om" | "en"): string {
  const line = (cells: readonly string[]) => cells.map((c) => (/[",;\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",");
  return `﻿${line(TEMPLATE_HEADERS[kind][locale])}\r\n${line(TEMPLATE_EXAMPLE[kind])}\r\n`;
}
