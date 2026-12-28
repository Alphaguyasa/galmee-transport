/**
 * Money given back on a later day than the sale: the day of the sale stays as it was settled, and the money counts on the
 * day it is given back, out of the drawer of the person who gave it back. Given back on the same day, a sale never was.
 */
import { moneySum, type SaleLine } from "./day-sales";

export type LateReturn = {
  id: string;
  kind: "ticket" | "parcel" | "standby";
  /** Seat, waybill or standby number. */
  no: number;
  who: string | null;
  phone: string | null;
  route: string;
  departureId: string | null;
  departsAt: string | null;
  amount: number;
  method: string;
  onboard: boolean;
  soldDay: string;
  soldAt: string;
  soldBy: string;
  givenDay: string;
  givenAt: string;
  givenBy: string;
  giver: string;
  reason: string | null;
};

/** Sales of the day that were given back on a later day: they still count on their day. */
export const lateSalesOf = (rows: readonly LateReturn[], day: string, seller?: string) =>
  rows.filter((r) => r.soldDay === day && r.givenDay > day && (!seller || r.soldBy === seller));

/** Given back on the day for sales of earlier days, newest first. */
export const givenBackOn = (rows: readonly LateReturn[], day: string, person?: string) =>
  rows.filter((r) => r.givenDay === day && r.soldDay < day && (!person || r.givenBy === person)).sort((a, b) => Date.parse(b.givenAt) - Date.parse(a.givenAt) || a.id.localeCompare(b.id));

/** What left a drawer; Telebirr and bank money goes back another way. */
export const givenCash = (rows: readonly LateReturn[]) => moneySum(rows.filter((r) => r.method === "cash"));

export const asSale = (r: LateReturn): SaleLine => ({ id: r.id, kind: r.kind, at: r.soldAt, sellerId: r.soldBy, amount: r.amount, method: r.method, onboard: r.onboard });

export const lateReturnHref = (r: LateReturn) =>
  r.kind === "parcel" ? `/parcels/${r.id}` : r.departureId ? `/departures/${r.departureId}` : "/cash";
