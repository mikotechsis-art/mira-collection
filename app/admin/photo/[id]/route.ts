import { isAdmin } from "@/lib/auth";
import { getPhoto } from "@/lib/inventory";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const photo = /^\d{1,9}$/.test(id) ? await getPhoto(Number(id)) : undefined;
  if (!photo) return new Response("No such photo.", { status: 404 });
  // A changed photo gets a new number, so the browser can keep this one.
  return new Response(new Uint8Array(photo.data), { headers: { "Content-Type": photo.type, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
