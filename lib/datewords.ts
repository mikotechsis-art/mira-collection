// Words with dates, for the admin and the bot. Kept apart from words.ts so that the shop does not load the Ethiopian calendar.
import { dayOf, showDay, showMonth } from "./dates";
import { words, type Key, type Lang } from "./words";

export function dateWords(lang: Lang, dictionary: Partial<Record<Key, string>>) {
  const day = (d: string) => showDay(d, lang);
  const span = (from: string, to: string) => (from === to ? day(from) : lang === "am" ? `ከ${day(from)} እስከ ${day(to)}` : `${day(from)} to ${day(to)}`);
  /** For receipts: says which calendar it is. */
  const dated = (d: Date | string) => `${day(dayOf(new Date(d)))}${lang === "am" ? " ዓ.ም." : ""}`;
  return { ...words<Key>(lang, dictionary), day, span, dated, month: (d: string) => showMonth(d, lang), when: (d: Date | string) => day(dayOf(new Date(d))) };
}
export type Words = ReturnType<typeof dateWords>;
