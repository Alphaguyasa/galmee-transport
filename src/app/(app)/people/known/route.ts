import { z } from "zod";
import { getUserId } from "@/server/dal/session";
import { knownName } from "@/server/dal/people";
import { phoneSchema } from "@/server/validation";

const bodySchema = z.object({ phone: phoneSchema });

/**
 * The name last given with a phone, for the sale and parcel forms. A route and not a server action, because actions
 * wait for each other and a slow answer here must never hold up a sale; a POST, so the phone stays out of the address.
 */
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!(await getUserId())) return Response.json({ name: null }, { status: 401, headers });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ name: null }, { status: 400, headers });
  return Response.json({ name: await knownName(parsed.data.phone) }, { headers });
}
