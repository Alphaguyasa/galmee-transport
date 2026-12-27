import { plainNumber } from "@/lib/galmee/typed-number";

/** CSV reading for imports from Excel or Google Sheets (saved as CSV). */

/** Splits CSV text into rows of cells (RFC 4180 quotes; comma, semicolon or tab, whichever the first line uses). */
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^﻿/, "");
  const firstLine = body.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  const delimiter = counts.reduce((best, c) => (c[1] > best[1] ? c : best), counts[0])[0];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"') {
        if (body[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/**
 * A number as spreadsheets write it: "1,250.50", "1 250", "850 ብር", "Br 90". Empty gives `empty`;
 * anything else that is not a plain non-negative number gives null.
 */
export function parseAmount(raw: string, empty: number | null): number | null {
  const v = plainNumber(raw.trim().replace(/^(birr|br\.?|etb|ብር)\s*/i, "").replace(/\s*(birr|br\.?|etb|ብር)$/i, ""));
  if (v === "") return empty;
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  return Number(v);
}
