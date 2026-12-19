import Link from "next/link";
import { addDays, daysBetween, isDay, ranges, startOf, today } from "@/lib/dates";
import { getWords } from "@/lib/lang";
import css from "./admin.module.css";

export type Search = Promise<Record<string, string | string[] | undefined>>;

/** The dates asked for in the address, or this month so far. */
export function readRange(asked: { from?: unknown; to?: unknown }) {
  const now = today();
  let from = isDay(asked.from) ? asked.from : startOf(now, "month"), to = isDay(asked.to) ? asked.to : now;
  if (from > to) [from, to] = [to, from];
  if (daysBetween(from, to) > 3660) from = addDays(to, -3660);
  return { from, to };
}

export async function DateRange({ path, from, to }: { path: string; from: string; to: string }) {
  const now = today(), { t } = await getWords();
  return (
    <div className={css.noprint}>
      <nav className={css.tabs} aria-label={t("Dates")}>
        {ranges().map(([label, f, u]) => <Link key={label} href={`${path}?from=${f}&to=${u}`} aria-current={f === from && u === to ? "page" : undefined}>{t(label)}</Link>)}
      </nav>
      <form className={css.search} key={from + to}>
        <label>{t("From")}<input type="date" name="from" defaultValue={from} max={now} required /></label>
        <label>{t("To")}<input type="date" name="to" defaultValue={to} max={now} required /></label>
        <button className={css.soft}>{t("Show these dates")}</button>
      </form>
    </div>
  );
}
