import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { query } from "./db";

const COOKIE = "shop_admin", DAYS = 14;
const password = () => process.env.ADMIN_PASSWORD ?? "";
export const adminReady = () => password().length >= 10;

// Changing ADMIN_PASSWORD signs everyone out.
const sign = (text: string) => createHmac("sha256", password()).update(text).digest();
export const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** Proof that this text came from here. It stops being right when the password changes. */
export const stamp = (text: string) => sign(`stamp:${text}`).toString("base64url");
export const stampFits = (text: string, given: string) => adminReady() && same(sign(`stamp:${text}`), Buffer.from(given, "base64url"));

/** The cookie says until when, and from which Telegram account if it was opened there. */
export const session = cache(async (): Promise<{ person?: { id: number; lang?: unknown } } | null> => {
  if (!adminReady()) return null;
  const [text, mac] = ((await cookies()).get(COOKIE)?.value ?? "").split("."), [until, person] = text.split("-");
  if (!mac || !(Number(until) > Date.now()) || !same(sign(`session:${text}`), Buffer.from(mac, "base64url"))) return null;
  // Removing a Telegram account signs it out at once.
  if (!person) return {};
  const [row] = await query<{ value: string }>("select value from settings where key = $1", [`telegram:${person}`]);
  return row ? { person: { id: Number(person), lang: (JSON.parse(row.value) as { lang?: unknown }).lang } } : null;
});
export const isAdmin = async () => !!(await session());

/** Every admin page calls this first. The sign-in form is at /admin. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin");
}

let fails: number[] = [];
export async function signIn(attempt: string, person?: { id: number }): Promise<string | null> {
  if (!adminReady()) return "Set ADMIN_PASSWORD first (at least 10 characters).";
  fails = fails.filter((t) => t > Date.now() - 10 * 60_000);
  if (fails.length >= 10) return "Too many wrong tries. Wait 10 minutes.";
  if (!same(sign(`login:${attempt}`), sign(`login:${password()}`))) { fails.push(Date.now()); return "Wrong password."; }
  await startSession(person);
  return null;
}
export async function startSession(person?: { id: number }) {
  const session = `${Date.now() + DAYS * 864e5}${person ? `-${person.id}` : ""}`;
  (await cookies()).set(COOKIE, `${session}.${sign(`session:${session}`).toString("base64url")}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 86400,
  });
}
export const signOut = async () => void (await cookies()).delete(COOKIE);
