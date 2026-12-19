import { isAdmin, stampFits } from "@/lib/auth";
import { exportFile } from "@/lib/export";
import { readRange } from "../../range";

export async function GET(request: Request, { params }: { params: Promise<{ what: string }> }) {
  const { pathname, search, searchParams } = new URL(request.url), [link, given] = `${pathname}${search}`.split("&stamp=");
  const allowed = !!given && Number(searchParams.get("until")) > Date.now() && stampFits(link, given); // a link made for Telegram
  if (!allowed && !(await isAdmin())) return new Response("Sign in first.", { status: 401 });
  const { what } = await params, { from, to } = readRange(Object.fromEntries(searchParams));
  const file = await exportFile(what, from, to);
  if (!file) return new Response("Nothing to download here.", { status: 404 });
  return new Response(file.body, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.name}"`, "Cache-Control": "no-store", "Access-Control-Allow-Origin": "https://web.telegram.org" },
  });
}
