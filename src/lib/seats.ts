/** Several seats sold in one go, as they travel in an address: "4,5,6". Unknown parts are dropped; sorted, each once. */
export function parseSeats(value: string | undefined): number[] {
  const seats = (value ?? "").split(",").map((s) => s.trim()).filter((s) => /^\d{1,2}$/.test(s)).map(Number).filter((n) => n >= 1 && n <= 80);
  return [...new Set(seats)].sort((a, b) => a - b);
}

export type SeatOutcome = { seat: number; result: "sold" | "saved" } | { seat: number; result: "refused"; error: string };

/** What happened to each seat of one sale: sold, waiting on this phone, or refused with the reason. */
export function splitOutcomes(outcomes: readonly SeatOutcome[]): { sold: number[]; saved: number[]; refused: { seat: number; error: string }[] } {
  return {
    sold: outcomes.filter((o) => o.result === "sold").map((o) => o.seat),
    saved: outcomes.filter((o) => o.result === "saved").map((o) => o.seat),
    refused: outcomes.flatMap((o) => (o.result === "refused" ? [{ seat: o.seat, error: o.error }] : [])),
  };
}
