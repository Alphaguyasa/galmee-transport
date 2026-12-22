import { addDays } from "@/lib/day";
import { holidayDay, holidaysBetween, type Holiday, type HolidayCode } from "@/lib/galmee/holidays";

/**
 * Planning the buses around a holiday: people travel home in the days before it and back in the days after, so the
 * same days around last year's feast (which moves in the Gregorian calendar) say how many trips each route needs.
 */

/** Days looked at before and after the holiday itself. */
export const DAYS_AROUND = 3;
/** How far ahead holidays are listed on the plan, and when the home screen starts to mention one. */
export const PLAN_AHEAD_DAYS = 90;
export const REMIND_DAYS = 21;
/** A day this full last year probably turned people away. */
export const FULL_PCT = 90;

/** Holidays people travel for. Good Friday falls inside Easter's days, and the start of Lent is not a day off. */
export function travelHolidays(today: string, aheadDays = PLAN_AHEAD_DAYS): Holiday[] {
  return holidaysBetween(today, addDays(today, aheadDays), today).filter((h) => h.publicHoliday && h.code !== "siklet");
}

/** The same holiday one year earlier, or null when its date is not known (a Muslim holiday outside the table). */
export function lastYearDay(code: HolidayCode, day: string): string | null {
  return holidayDay(code, Number(day.slice(0, 4)) - 1);
}

export type PlanDeparture = { routeId: string; origin: string; destination: string; day: string; seats: number; sold: number; status: string };

export type PlanDay = {
  /** Days from the holiday: -3 is three days before it. */
  offset: number;
  day: string;
  last: { trips: number; sold: number; full: number | null } | null;
  /** Trips on the board for this day now. */
  trips: number;
  /** Trips still missing to carry last year's passengers; null without last year's figures. */
  missing: number | null;
};
export type RoutePlan = { routeId: string; origin: string; destination: string; usualTrips: number | null; days: PlanDay[]; missing: number };

type Sum = { trips: number; seats: number; sold: number };
const key = (routeId: string, day: string) => `${routeId} ${day}`;

function sumByDay(list: readonly PlanDeparture[]): Map<string, Sum> {
  const out = new Map<string, Sum>();
  for (const d of list) {
    if (d.status === "cancelled") continue;
    const s = out.get(key(d.routeId, d.day)) ?? { trips: 0, seats: 0, sold: 0 };
    out.set(key(d.routeId, d.day), { trips: s.trips + 1, seats: s.seats + d.seats, sold: s.sold + d.sold });
  }
  return out;
}

/**
 * Per route, each day around the holiday: last year's trips and passengers, the trips on the board now, and how many
 * more it takes to carry last year's passengers with buses of the same size. Days already past are left out.
 * `usual` are the last weeks' departures, for what a normal day looks like (`usualDays` days).
 */
export function holidayPlan(input: {
  holiday: string;
  lastHoliday: string | null;
  today: string;
  lastYear: readonly PlanDeparture[];
  now: readonly PlanDeparture[];
  usual: readonly PlanDeparture[];
  usualDays: number;
}): RoutePlan[] {
  const { holiday, lastHoliday, today } = input;
  const last = sumByDay(input.lastYear);
  const now = sumByDay(input.now);
  const usual = new Map<string, number>();
  for (const d of input.usual) if (d.status !== "cancelled") usual.set(d.routeId, (usual.get(d.routeId) ?? 0) + 1);
  const names = new Map<string, { origin: string; destination: string }>();
  for (const d of [...input.lastYear, ...input.usual, ...input.now]) names.set(d.routeId, { origin: d.origin, destination: d.destination });

  return [...names]
    .map(([routeId, name]) => {
      const days: PlanDay[] = [];
      for (let offset = -DAYS_AROUND; offset <= DAYS_AROUND; offset++) {
        const day = addDays(holiday, offset);
        if (day < today) continue;
        const before = lastHoliday ? last.get(key(routeId, addDays(lastHoliday, offset))) : undefined;
        const trips = now.get(key(routeId, day))?.trips ?? 0;
        const seatsPerTrip = before ? before.seats / before.trips : 0;
        const needed = before && seatsPerTrip > 0 ? Math.ceil(before.sold / seatsPerTrip) : null;
        days.push({
          offset,
          day,
          last: before ? { trips: before.trips, sold: before.sold, full: before.seats > 0 ? Math.round((before.sold / before.seats) * 100) : null } : null,
          trips,
          missing: needed === null ? null : Math.max(0, needed - trips),
        });
      }
      const count = usual.get(routeId);
      return {
        routeId,
        ...name,
        usualTrips: count ? Math.max(1, Math.round(count / input.usualDays)) : null,
        days,
        missing: days.reduce((n, d) => n + (d.missing ?? 0), 0),
      };
    })
    .sort((a, b) => b.missing - a.missing || `${a.origin} ${a.destination}`.localeCompare(`${b.origin} ${b.destination}`));
}
