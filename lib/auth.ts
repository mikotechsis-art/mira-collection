import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const COOKIE = "shop_admin", DAYS = 14;
const password = () => process.env.ADMIN_PASSWORD ?? "";
export const adminReady = () => password().length >= 10;

// Changing ADMIN_PASSWORD signs everyone out.
const sign = (text: string) => createHmac("sha256", password()).update(text).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

export async function isAdmin() {
  if (!adminReady()) return false;
  const [until, mac] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  return !!mac && Number(until) > Date.now() && same(sign(`session:${until}`), Buffer.from(mac, "base64url"));
}

/** Every admin page calls this first. The sign-in form is at /admin. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin");
}

let fails: number[] = [];
export async function signIn(attempt: string): Promise<string | null> {
  if (!adminReady()) return "Set ADMIN_PASSWORD first (at least 10 characters).";
  fails = fails.filter((t) => t > Date.now() - 10 * 60_000);
  if (fails.length >= 10) return "Too many wrong tries. Wait 10 minutes.";
  if (!same(sign(`login:${attempt}`), sign(`login:${password()}`))) { fails.push(Date.now()); return "Wrong password."; }
  const until = Date.now() + DAYS * 864e5;
  (await cookies()).set(COOKIE, `${until}.${sign(`session:${until}`).toString("base64url")}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 86400,
  });
  return null;
}
export const signOut = async () => void (await cookies()).delete(COOKIE);
