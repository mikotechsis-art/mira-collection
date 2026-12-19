import "server-only";

// Requests to Telegram, made as the bot.

export const token = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
export const telegramReady = () => /^\d+:[\w-]{30,}$/.test(token());
const API = process.env.TELEGRAM_API ?? "https://api.telegram.org"; // only changed by tests
/** This site's address when it is online. Telegram only accepts https. */
export function siteUrl() {
  const site = process.env.RENDER_EXTERNAL_URL ?? process.env.SITE_URL ?? "";
  return site.startsWith("https://") ? site.replace(/\/$/, "") : "";
}

type Answer<T> = { ok: boolean; result?: T; description?: string };
export async function ask<T = unknown>(method: string, body: Record<string, unknown> | FormData): Promise<Answer<T>> {
  const json = !(body instanceof FormData);
  return fetch(`${API}/bot${token()}/${method}`, {
    method: "POST", signal: AbortSignal.timeout(20_000), ...(json ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { body }),
  }).then((x) => x.json() as Promise<Answer<T>>).catch(() => ({ ok: false, description: "no answer" })); // the real error could hold the token
}
export async function call(method: string, body: Record<string, unknown> | FormData) {
  const r = await ask(method, body), fine = r.ok || /not modified/.test(r.description ?? "");
  if (!fine) console.error(`Telegram ${method}: ${r.description}`);
  return fine;
}
export const safe = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
