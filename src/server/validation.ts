import { z } from "zod";
import { MAX_REPEAT_DAYS } from "@/lib/repeat-departure";
import { plainTyped } from "@/lib/galmee/typed-number";
import { PAPER_KINDS } from "@/lib/papers";
import { COST_KINDS, PAID_FROM } from "@/lib/trip-costs";

export const MIN_PASSWORD = 10;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().max(128),
});

export const signupSchema = credentialsSchema.extend({
  password: z.string().min(MIN_PASSWORD).max(128),
});

// Ethiopian mobile/landline: 09xxxxxxxx, 07xxxxxxxx or +2519xxxxxxxx; spaces and dashes allowed.
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+251|0)[1-9]\d{8}$/));

export const onboardingSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
});

export function formToObject(formData: FormData, keys: readonly string[]) {
  return Object.fromEntries(keys.map((k) => [k, formData.get(k) ?? ""]));
}

const uuid = z.string().uuid();
/** Numbers as people type them: "1,250.50" and "12,5". */
const typed = <T extends z.ZodType>(number: T) => z.preprocess(plainTyped, number);
const money = typed(z.coerce.number().positive().max(1_000_000));
const optional = (max: number) => z.string().trim().max(max).optional().default("");
const optionalPhone = z.union([z.literal(""), phoneSchema]);
export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const METHODS = ["cash", "telebirr", "cbe_birr", "bank"] as const;
const clientRef = z.union([z.literal(""), uuid]).optional().default("");

export const routeSchema = z.object({
  origin: z.string().trim().min(2).max(80),
  destination: z.string().trim().min(2).max(80),
  fare: money,
});
export const vehicleSchema = z.object({
  plate: z.string().trim().min(2).max(20),
  name: optional(60),
  seats: z.coerce.number().int().min(4).max(80),
});
export const driverSchema = z.object({ name: z.string().trim().min(2).max(120), phone: optionalPhone });
export const routeEditSchema = routeSchema.extend({ id: uuid });
export const vehicleEditSchema = vehicleSchema.extend({ id: uuid });
export const driverEditSchema = driverSchema.extend({ id: uuid });
export const setupActiveSchema = z.object({ id: uuid, kind: z.enum(["route", "vehicle", "driver"]), active: z.enum(["true", "false"]) });
export const departureSchema = z.object({
  route: uuid,
  vehicle: uuid,
  driver: z.union([z.literal(""), uuid]),
  day: daySchema,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  fare: z.union([z.literal(""), money]),
  /** The same departure on this many days after the first one too. */
  repeat: z.union([z.literal("").transform(() => 0), z.coerce.number().int().min(0).max(MAX_REPEAT_DAYS)]),
});
export const changeDepartureSchema = z.object({
  departure: uuid,
  vehicle: uuid,
  driver: z.union([z.literal(""), uuid]),
  day: daySchema,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reason: z.string().trim().min(2).max(200),
  tell: z.enum(["", "1"]),
});
export const moveTicketSchema = z.object({ ticket: uuid, to: uuid, seat: z.coerce.number().int().min(1).max(80) });
export const saleSchema = z.object({
  departure: uuid,
  seat: z.coerce.number().int().min(1).max(80),
  phone: optionalPhone,
  name: optional(120),
  method: z.enum(METHODS),
  channel: z.enum(["office", "onboard"]),
  clientRef,
});
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const charterSchema = z.object({
  charter: z.union([z.literal(""), uuid]),
  name: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  pickup: z.string().trim().min(2).max(120),
  destination: z.string().trim().min(2).max(120),
  startDay: daySchema,
  startTime: clock,
  endDay: daySchema,
  endTime: clock,
  price: money,
  vehicle: z.union([z.literal(""), uuid]),
  driver: z.union([z.literal(""), uuid]),
  note: optional(300),
  clientRef: z.union([z.literal(""), uuid]),
});
export const charterStatusSchema = z.object({ charter: uuid, status: z.enum(["confirmed", "done", "cancelled"]), reason: z.string().trim().max(200) });
export const charterPaymentSchema = z.object({ charter: uuid, amount: money, method: z.enum(METHODS), clientRef: uuid });
export const takeBackSchema = z.object({ payment: uuid, reason: z.string().trim().min(3).max(200) });
export const voidSchema = z.object({ ticket: uuid, departure: uuid, reason: z.string().trim().min(2).max(300) });
export const departureStatusSchema = z.object({ departure: uuid, status: z.enum(["boarding", "departed", "arrived", "cancelled"]) });
export const standbySchema = z.object({ departure: uuid, phone: optionalPhone, name: optional(120), method: z.enum(METHODS), clientRef });
export const seatStandbySchema = z.object({ departure: uuid, seat: z.coerce.number().int().min(1).max(80) });
export const refundStandbySchema = z.object({ departure: uuid, standby: uuid, reason: z.string().trim().min(2).max(300) });
export const checkSchema = z.object({ departure: uuid, code: z.string().regex(/^[2-9A-Y]{6}$/), clientRef: uuid });
/** A ticket's passenger put right; an emptied field is taken off the ticket. */
export const fixTicketSchema = z.object({ ticket: uuid, name: z.union([z.literal(""), z.string().trim().min(2).max(120)]), phone: optionalPhone });

export const parcelSchema = z.object({
  route: uuid,
  senderName: z.string().trim().min(2).max(120),
  senderPhone: optionalPhone,
  receiverName: z.string().trim().min(2).max(120),
  receiverPhone: phoneSchema,
  description: z.string().trim().min(2).max(300),
  weight: z.union([z.literal(""), typed(z.coerce.number().positive().max(100_000))]),
  fee: typed(z.coerce.number().min(0).max(1_000_000)),
  method: z.enum(METHODS),
  clientRef,
});
/** A parcel put right: everything but the route, the fee and how it was paid. */
export const fixParcelSchema = parcelSchema.pick({ senderName: true, senderPhone: true, receiverName: true, receiverPhone: true, description: true, weight: true }).extend({ parcel: uuid });
export const collectParcelSchema = z.object({ parcel: uuid, to: z.string().trim().min(2).max(120) });
export const parcelStatusSchema = z.object({
  parcel: uuid,
  status: z.enum(["loaded", "arrived", "collected", "cancelled"]),
  departure: z.union([z.literal(""), uuid]).optional().default(""),
});
export const handoverSchema = z.object({
  day: daySchema,
  kind: z.enum(["seller", "vehicle"]),
  subject: uuid,
  amount: money,
  note: optional(300),
  clientRef,
});
export const costSchema = z
  .object({ day: daySchema, kind: z.enum(COST_KINDS), amount: money, paidFrom: z.enum(PAID_FROM), vehicle: z.union([z.literal(""), uuid]), departure: z.union([z.literal(""), uuid]), note: optional(200), clientRef })
  .refine((c) => c.vehicle !== "" || c.departure !== "", { path: ["vehicle"] })
  .refine((c) => c.kind !== "other" || c.note !== "", { path: ["note"] });
export const strikeOutCostSchema = z.object({ cost: uuid, reason: z.string().trim().min(2).max(200) });
const odo = z.union([z.literal(""), typed(z.coerce.number().int().min(0).max(5_000_000))]);
const fuelAmounts = {
  litres: typed(z.coerce.number().positive().max(600)),
  cost: money,
  odo,
  station: optional(60),
  note: optional(120),
};
export const fuelSchema = z.object({ bus: uuid, day: daySchema, ...fuelAmounts, clientRef });
export const fixFuelSchema = z.object({ fill: uuid, ...fuelAmounts });

export const reverseHandoverSchema = z.object({ handover: uuid, day: daySchema });

/** "vehicle:<id>" or "driver:<id>", as the form's one list of buses and drivers sends it. */
const holderSchema = z
  .string()
  .transform((v) => v.split(":"))
  .pipe(z.tuple([z.enum(["vehicle", "driver"]), uuid]));
export const paperSchema = z.object({ holder: holderSchema, kind: z.enum(PAPER_KINDS), label: optional(60), number: optional(60), day: daySchema });
export const renewPaperSchema = z.object({ id: uuid, number: optional(60), day: daySchema });
export const dropPaperSchema = z.object({ id: uuid });
