import { NextResponse, type NextRequest } from "next/server";
import { openResetLink } from "@/server/dal/new-password";

/** The link in the "forgot password" email ends here. */
export async function GET(request: NextRequest) {
  const to = request.nextUrl.clone();
  const opened = await openResetLink(to.searchParams.get("code"));
  to.pathname = opened ? "/new-password" : "/forgot";
  to.search = opened ? "" : "?link=old";
  return NextResponse.redirect(to);
}
