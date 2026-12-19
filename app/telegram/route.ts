import { after } from "next/server";
import { answer, fromTelegram } from "@/lib/bot";

/** Telegram sends every message to the bot here. */
export async function POST(request: Request) {
  if (!fromTelegram(request.headers.get("x-telegram-bot-api-secret-token"))) return new Response("Not allowed.", { status: 401 });
  const update = await request.json().catch(() => null);
  // Telegram gets its answer at once, so it never sends the same message again.
  if (update && typeof update === "object") after(() => answer(update).catch((e) => console.error("The bot could not answer", e)));
  return new Response("ok");
}
