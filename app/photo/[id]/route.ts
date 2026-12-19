import { shopPhoto } from "@/lib/shop";

/** Photos for customers. Hidden items answer 404; the owner sees those through /admin/photo. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const photo = /^\d{1,9}$/.test(id) ? await shopPhoto(Number(id)) : undefined;
  if (!photo) return new Response("No such photo.", { status: 404 });
  return new Response(new Uint8Array(photo.data), { headers: { "Content-Type": photo.type, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
