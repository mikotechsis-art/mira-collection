"use server";
import { cookies } from "next/headers";
import { after } from "next/server";
import { session } from "@/lib/auth";
import { showCommands, tellNewOrder } from "@/lib/bot";
import { getWords } from "@/lib/lang";
import { createOrder, type PlaceResult } from "@/lib/orders";
import { setPersonLang } from "@/lib/telegram";
import { isLang } from "@/lib/words";

/** Remembers the language on this phone or computer. Inside Telegram it changes for the bot too. */
export async function setLanguage(lang: unknown) {
  if (!isLang(lang)) return;
  (await cookies()).set("lang", lang, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  const person = (await session())?.person;
  if (!person) return;
  await setPersonLang(person.id, lang);
  after(() => showCommands(person.id, lang));
}

export async function placeOrder(input: unknown): Promise<PlaceResult> {
  const { t, say } = await getWords();
  // Hidden field that only bots fill in.
  if (typeof input === "object" && input && "website" in input && input.website) return { ok: false, error: t("The order could not be sent.") };
  try {
    return await createOrder(input, say, (id) => after(() => tellNewOrder(id).catch((e) => console.error("New order message failed", e))));
  } catch (e) {
    console.error("Order could not be saved", e);
    return { ok: false, error: t("The order was not saved. Please try again in a moment.") };
  }
}
