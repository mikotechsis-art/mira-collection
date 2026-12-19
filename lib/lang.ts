import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { ADMIN_AM } from "./am-admin";
import { SHOP_AM } from "./am-shop";
import { session } from "./auth";
import { dateWords, type Words } from "./datewords";
import { isLang, type Lang } from "./words";

const ALL = { ...SHOP_AM, ...ADMIN_AM };
export const wordsIn = (lang: Lang): Words => dateWords(lang, ALL);

/** A Telegram account has one language for the bot and the app. Everyone else: the one they chose, or their browser's. */
export const getLang = cache(async (): Promise<Lang> => {
  const chosen = (await session().catch(() => null))?.person?.lang ?? (await cookies()).get("lang")?.value;
  if (isLang(chosen)) return chosen;
  return /^\s*am\b/i.test((await headers()).get("accept-language") ?? "") ? "am" : "en";
});
export const getWords = async () => wordsIn(await getLang());
