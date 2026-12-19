import { isAdmin } from "@/lib/auth";

const HOST = "img.ltwebstatic.com"; // where Shein keeps its product pictures
const BIGGEST = 5_000_000;

/** Brings in one Shein picture for the photo box. Browsers may not read it straight from Shein. */
export async function GET(request: Request) {
  if (!(await isAdmin())) return new Response("Sign in first.", { status: 401 });
  const asked = URL.parse(new URL(request.url).searchParams.get("url") ?? "");
  // Only this one address, and no redirects, so the server cannot be sent anywhere else.
  if (asked?.hostname !== HOST || asked.port) return new Response("Only Shein pictures can be used.", { status: 400 });
  try {
    const r = await fetch(`https://${HOST}${asked.pathname}`, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const type = r.headers.get("content-type")?.split(";")[0] ?? "";
    if (!r.ok || !r.body || !/^image\/(jpeg|png|webp|avif)$/.test(type)) throw new Error(`Shein answered ${r.status} ${type}`);
    const parts: Uint8Array[] = [];
    let size = 0;
    const reader = r.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      if ((size += part.value.length) > BIGGEST) { await reader.cancel(); throw new Error("Picture too large"); }
      parts.push(part.value);
    }
    return new Response(Buffer.concat(parts), { headers: { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    console.error("Shein picture failed", e);
    return new Response("That picture could not be opened.", { status: 502 });
  }
}
