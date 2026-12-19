import "server-only";
import { query, UserError } from "./db";
import { getItem, getPhoto } from "./inventory";
import { wordsIn } from "./lang";
import { ask, call, cut, safe, siteUrl, telegramReady, token } from "./telegram-api";
import { isLang, type Lang } from "./words";

// The shop's Telegram channel. New items are posted there. Posts never hold costs, profit, piece counts or Shein links.

export type Channel = { id: number; title: string; username?: string; lang: Lang };
type Chat = { id: number; type: string; title?: string; username?: string };
export type Member = { status: string; can_post_messages?: boolean };
export const mayPost = (m?: Member) => m?.status === "administrator" && m.can_post_messages === true;

export async function getChannel(): Promise<Channel | null> {
  const [row] = await query<{ value: string }>("select value from settings where key = 'channel'");
  return row ? (JSON.parse(row.value) as Channel) : null;
}
export async function saveChannel(chat: Chat, lang: Lang) {
  const channel: Channel = { id: chat.id, title: chat.title ?? chat.username ?? "", username: chat.username, lang };
  await query("insert into settings (key, value) values ('channel', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(channel)]);
}
export const forgetChannel = () => query("delete from settings where key = 'channel'");
export async function setChannelLang(lang: unknown) {
  if (isLang(lang)) await query("update settings set value = jsonb_set(value::jsonb, '{lang}', to_jsonb($1::text))::text where key = 'channel'", [lang]);
}

/** Connects a public channel by its name or link. */
export async function connectChannel(typed: unknown, lang: Lang) {
  if (!telegramReady()) throw new UserError("The bot is not connected yet. Add TELEGRAM_BOT_TOKEN to this site's settings.");
  const name = String(typed ?? "").trim().match(/^(?:https?:\/\/)?(?:(?:www\.)?(?:t|telegram)\.me\/(?:s\/)?|@)?([a-z]\w{3,31})\/?$/i)?.[1];
  if (!name) throw new UserError("Enter the channel's name, such as @mychannel.");
  const { ok, result: chat, description } = await ask<Chat>("getChat", { chat_id: `@${name}` });
  if (!ok && description === "no answer") throw new UserError("Telegram did not answer. Please try again in a moment.");
  if (!chat || chat.type !== "channel") throw new UserError("No channel was found with that name. Check the spelling.");
  const member = await ask<Member>("getChatMember", { chat_id: chat.id, user_id: Number(token().split(":")[0]) });
  if (!mayPost(member.result)) throw new UserError("The bot cannot post there yet. Make it an admin of the channel, with permission to post messages.");
  await saveChannel(chat, lang);
}

export async function postedAt(id: number): Promise<Date | null> {
  return (await query<{ posted_at: Date | null }>("select posted_at from items where id = $1", [id])).at(0)?.posted_at ?? null;
}

/** Posts one item: photo, name, price, the sizes in stock, and a button when customers can order it in the shop. */
export async function postItem(id: number) {
  const channel = await getChannel(), item = await getItem(id);
  if (!channel) throw new UserError("Connect your channel first.");
  if (!item) throw new UserError("That item no longer exists.");
  if (item.archived) throw new UserError("This item is archived. Bring it back first.");
  const { t, br } = wordsIn(channel.lang), sizes = item.sizes.filter((s) => s.qty > 0).map((s) => s.size), site = siteUrl();
  const text = [`<b>${safe(item.name)}</b>`, "", t("Price: {x}", { x: br(item.price) }), ...(sizes.length ? [t("Sizes: {x}", { x: safe(cut(sizes.join(", "), 600)) })] : [])].join("\n");
  const keys = item.visible && site ? { inline_keyboard: [[{ text: t("Order in the shop"), url: `${site}/#shop` }]] } : undefined;
  const photo = item.photo ? await getPhoto(item.photo) : undefined;
  let sent: boolean;
  if (photo) {
    const form = new FormData();
    form.set("chat_id", String(channel.id));
    form.set("caption", text);
    form.set("parse_mode", "HTML");
    if (keys) form.set("reply_markup", JSON.stringify(keys));
    form.set("photo", new Blob([new Uint8Array(photo.data)], { type: photo.type }), `item.${photo.type.split("/")[1]}`);
    sent = await call("sendPhoto", form);
  } else sent = await call("sendMessage", { chat_id: channel.id, text, parse_mode: "HTML", ...(keys && { reply_markup: keys }) });
  if (!sent) throw new UserError("It was not posted to your channel. Check that the bot is still an admin there, then try again.");
  await query("update items set posted_at = now() where id = $1", [id]);
}
