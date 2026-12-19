import "server-only";
import { createHmac } from "node:crypto";
import { same, stamp } from "./auth";
import { query } from "./db";
import { isLang, type Lang } from "./words";

// Signing in from the Telegram mini app. Telegram signs who the person is with the bot's token.
// An account has to give the admin password once. After that it is remembered in settings.

const token = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
export const telegramReady = () => /^\d+:[\w-]{30,}$/.test(token());
const HOUR = 3600;

export type Person = { id: number; name: string };
/** Who Telegram says this is, or null when the text was not signed for our bot or is too old. */
export function readPerson(data: unknown, maxAge = HOUR): Person | null {
  if (!telegramReady() || typeof data !== "string" || !data || data.length > 8000) return null;
  const all = new URLSearchParams(data), hash = all.get("hash") ?? "";
  all.delete("hash");
  if (new Set(all.keys()).size !== [...all.keys()].length) return null;
  const text = [...all].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const key = createHmac("sha256", "WebAppData").update(token()).digest();
  if (!same(createHmac("sha256", key).update(text).digest(), Buffer.from(hash, "hex"))) return null;
  const age = Date.now() / 1000 - Number(all.get("auth_date"));
  if (!(age > -300 && age < maxAge)) return null;
  try {
    const u = JSON.parse(all.get("user") ?? "") as { id?: unknown; first_name?: unknown; last_name?: unknown };
    if (!Number.isSafeInteger(u.id) || (u.id as number) <= 0) return null;
    return { id: u.id as number, name: [u.first_name, u.last_name].filter((x) => typeof x === "string" && x).join(" ").slice(0, 100) || "Telegram user" };
  } catch { return null; }
}

// The stamp is made with the admin password, so changing the password forgets every account.
const key = (id: number) => `telegram:${id}`;
type Row = { key: string; value: string };
const read = (r: Row) => JSON.parse(r.value) as { name: string; stamp: string; quiet?: boolean; lang?: unknown };
const good = (r: Row) => read(r).stamp === stamp(r.key);

async function find(id: number) {
  const [row] = await query<Row>("select key, value from settings where key = $1", [key(id)]);
  return row && good(row) ? read(row) : null;
}
export const isRemembered = async (id: number) => !!(await find(id));
/** The language this person chose for the bot, if any. */
export async function chosenLang(id: number): Promise<Lang | undefined> {
  const lang = (await find(id))?.lang;
  return isLang(lang) ? lang : undefined;
}
export const setPersonLang = (id: number, lang: Lang) =>
  query("update settings set value = jsonb_set(value::jsonb, '{lang}', to_jsonb($2::text))::text where key = $1", [key(id), lang]);
export const remember = (p: Person, lang: Lang) =>
  query("insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value", [key(p.id), JSON.stringify({ name: p.name, stamp: stamp(key(p.id)), lang })]);
export const forget = (id: number) => query("delete from settings where key = $1", [key(id)]);
/** Messages about new orders are on until the person turns them off. */
export const setAlerts = (id: number, on: boolean) =>
  query("update settings set value = jsonb_set(value::jsonb, '{quiet}', to_jsonb($2::boolean))::text where key = $1", [key(id), !on]);
export const alertsOn = async (id: number) => (await rememberedPeople()).some((p) => p.id === id && p.alerts);
export async function rememberedPeople(): Promise<(Person & { alerts: boolean; lang: Lang })[]> {
  const rows = await query<Row>("select key, value from settings where key like 'telegram:%' order by key");
  return rows.filter(good).map((r) => { const p = read(r); return { id: Number(r.key.slice(9)), name: p.name, alerts: !p.quiet, lang: isLang(p.lang) ? p.lang : "en" }; });
}
