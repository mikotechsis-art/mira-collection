import Link from "next/link";
import { addDays, daysBetween, isDay, startOf, today } from "@/lib/dates";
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

export function DateRange({ path, from, to }: { path: string; from: string; to: string }) {
  const now = today(), month = startOf(now, "month"), lastMonth = startOf(addDays(month, -1), "month");
  const ranges = [
    ["Today", now, now], ["This week", startOf(now, "week"), now], ["This month", month, now],
    ["Last month", lastMonth, addDays(month, -1)], ["This year", `${now.slice(0, 4)}-01-01`, now],
  ];
  return (
    <div className={css.noprint}>
      <nav className={css.tabs} aria-label="Dates">
        {ranges.map(([label, f, u]) => <Link key={label} href={`${path}?from=${f}&to=${u}`} aria-current={f === from && u === to ? "page" : undefined}>{label}</Link>)}
      </nav>
      <form className={css.search} key={from + to}>
        <label>From<input type="date" name="from" defaultValue={from} max={now} required /></label>
        <label>To<input type="date" name="to" defaultValue={to} max={now} required /></label>
        <button className={css.soft}>Show these dates</button>
      </form>
    </div>
  );
}
