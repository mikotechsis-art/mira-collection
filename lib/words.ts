// The two languages of the shop, for server and browser code. English text is the key to the Amharic.
import { createElement, Fragment, type ReactNode } from "react";
import type { ADMIN_AM } from "./am-admin";
import type { SHOP_AM } from "./am-shop";
import { dayOf, showDay, showMonth } from "./dates";
import { SHOP } from "./products";

export const LANGS = { en: "English", am: "አማርኛ" } as const;
export type Lang = keyof typeof LANGS;
export const isLang = (v: unknown): v is Lang => v === "en" || v === "am";
export type ShopKey = keyof typeof SHOP_AM;
export type Key = ShopKey | keyof typeof ADMIN_AM;
/** { br: 500 } is an amount of money, written the way each language writes it. */
export type Vars = Record<string, string | number | { br: number }>;

export function words<K extends string>(lang: Lang, dictionary: Partial<Record<K, string>>) {
  const known = dictionary as Record<string, string>;
  const money = (n: number) => `${n.toLocaleString("en-US")} ${lang === "am" ? "ብር" : SHOP.currency}`;
  /** Whole Br, rounded the same way above and below 0. */
  const br = (n: number) => money(Math.sign(n) * Math.round(Math.abs(n)) || 0);
  /** For text that may not be in the dictionary, such as a message from the server. */
  const say = (text: string, vars: Vars = {}) =>
    (lang === "am" && Object.hasOwn(known, text) ? known[text] : text).replace(/\{(\w+)\}/g, (all, k: string) => {
      const v = Object.hasOwn(vars, k) ? vars[k] : all;
      return typeof v === "object" ? money(v.br) : String(v);
    });
  const t = (text: K, vars?: Vars) => say(text, vars);
  /** The same with links or bold text in the gaps. */
  const rich = (text: K, parts: Record<string, ReactNode>) =>
    say(text).split(/\{(\w+)\}/g).map((part, i) => createElement(Fragment, { key: i }, i % 2 ? parts[part] : part));
  const day = (d: string) => showDay(d, lang);
  const span = (from: string, to: string) => (from === to ? day(from) : lang === "am" ? `ከ${day(from)} እስከ ${day(to)}` : `${day(from)} to ${day(to)}`);
  return { lang, money, br, say, t, rich, day, span, month: (d: string) => showMonth(d, lang), when: (d: Date | string) => day(dayOf(new Date(d))) };
}
export type Words = ReturnType<typeof words<Key>>;
