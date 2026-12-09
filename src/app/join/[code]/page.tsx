import { normalizeCode } from "@/lib/galmee/staff";
import { JoinPage } from "../join-page";

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Only the code's own characters reach the form; anything else in the link is dropped.
  // A broken escape (a stray "%") is not decoded rather than failing the page.
  let raw = code;
  try {
    raw = decodeURIComponent(code);
  } catch {}
  return <JoinPage code={normalizeCode(raw).replace(/[^A-Z0-9]/g, "").slice(0, 6)} />;
}
