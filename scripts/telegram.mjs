// Connects the bot to the site: button, commands and messages. Run it once the site is online:  node scripts/telegram.mjs [site address]
// It reads TELEGRAM_BOT_TOKEN from .env.render and never prints it.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const site = new URL(process.argv[2] ?? "https://mira-collection.onrender.com");
const token = readFileSync(new URL("../.env.render", import.meta.url), "utf8").match(/^TELEGRAM_BOT_TOKEN=\s*"?([^"\s]+)/m)?.[1];
if (!token) { console.error("Add a line TELEGRAM_BOT_TOKEN=... to .env.render first."); process.exit(1); }

async function call(method, body = {}) {
  let r;
  try { r = await (await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json(); }
  catch { console.error("Telegram could not be reached. Check your internet."); process.exit(1); } // the error itself could hold the token
  if (!r.ok) { console.error(`${method}: ${r.description}`); process.exit(1); }
  return r.result;
}
const secret = createHmac("sha256", token).update("webhook").digest("hex"), hook = new URL("/telegram", site).href;
const me = await call("getMe");
// The site has to know the same token, or it would turn the bot's messages away.
const ready = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret }, body: "{}", signal: AbortSignal.timeout(90_000) }).then((r) => r.status, () => 0);
if (ready !== 200) {
  console.error(ready === 401 ? "The site is up, but its TELEGRAM_BOT_TOKEN is missing or different. Set it on the host first." : ready === 404 || ready === 405 ? "The site does not have the bot yet. Put the newest version online first." : `The site did not answer properly (${ready}).`);
  process.exit(1);
}
await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Open admin", web_app: { url: new URL("/admin", site).href } } });
await call("setMyCommands", { commands: [
  ["menu", "Everything in one place"], ["today", "Today's sales and profit"], ["orders", "Newest orders"], ["unpaid", "Who still has to pay"], ["stock", "Stock, low and sold out"],
  ["report", "Sales and profit by week, month or year"], ["expenses", "What was spent"], ["excel", "Get an Excel file"], ["language", "አማርኛ / English"],
].map(([command, description]) => ({ command, description })) });
await call("setMyDescription", { description: "Orders, stock, expenses and reports for the shop owner. Press Start to begin." });
await call("setMyShortDescription", { short_description: "Shop admin: orders, stock, expenses and reports." });
await call("setWebhook", { url: hook, secret_token: secret, allowed_updates: ["message", "callback_query", "my_chat_member"], max_connections: 5 });
console.log(`Done. Open https://t.me/${me.username} and press Start.`);
