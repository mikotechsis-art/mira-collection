import Link from "next/link";
import { addDays, daysBetween, isDay, ranges, startOf, today } from "@/lib/dates";
import { DateField } from "@/components/datefield";
import { getWords } from "@/lib/lang";
import type { Lang } from "@/lib/words";
import css from "./admin.module.css";

export type Search = Promise<Record<string, string | string[] | undefined>>;

/** The dates asked for in the address, or this month so far. */
export function readRange(asked: { from?: unknown; to?: unknown }, lang: Lang) {
  const now = today();
  let from = isDay(asked.from) ? asked.from : startOf(now, "month", lang), to = isDay(asked.to) ? asked.to : now;
  if (from > to) [from, to] = [to, from];
  if (daysBetween(from, to) > 3660) from = addDays(to, -3660);
  return { from, to };
}

export async function DateRange({ path, from, to }: { path: string; from: string; to: string }) {
  const now = today(), { t, lang } = await getWords();
  return (
    <div className={css.noprint}>
      <nav className={css.tabs} aria-label={t("Dates")}>
        {ranges(lang).map(([label, f, u]) => <Link key={label} href={`${path}?from=${f}&to=${u}`} aria-current={f === from && u === to ? "page" : undefined}>{t(label)}</Link>)}
      </nav>
      <form className={css.search} key={from + to}>
        <DateField label={t("From")} name="from" defaultValue={from} max={now} />
        <DateField label={t("To")} name="to" defaultValue={to} max={now} />
        <button className={css.soft}>{t("Show these dates")}</button>
      </form>
    </div>
  );
}
