// Days are written as YYYY-MM-DD and always mean a day in the shop's own time zone.
import { monthNames, toEC, toGC } from "kenat";
import { SHOP } from "./products";

const inShop = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP.timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
export const dayOf = (d: Date) => inShop.format(d);
export const today = () => dayOf(new Date());

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
export function isDay(v: unknown): v is string {
  return typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(+utc(v)) && utc(v).toISOString().startsWith(v);
}
export const addDays = (day: string, n: number) => new Date(+utc(day) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((+utc(b) - +utc(a)) / 864e5);

/* Days are always saved and sent as YYYY-MM-DD. Only months, years and what people read follow the language:
   English uses the Gregorian calendar, Amharic the Ethiopian one (13 months, the last of 5 or 6 days). */
type Lang = "en" | "am";
export function ethiopian(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return toEC(y, m, d);
}
export function fromEthiopian(year: number, month: number, day: number) {
  const g = toGC(year, month, day);
  return `${g.year}-${String(g.month).padStart(2, "0")}-${String(g.day).padStart(2, "0")}`;
}
/** Months counted from year 0, so that they can be added and compared. */
const monthOf = (day: string, lang: Lang) => {
  if (lang === "am") { const e = ethiopian(day); return e.year * 13 + e.month - 1; }
  return Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
};
const firstOf = (n: number, lang: Lang) =>
  lang === "am" ? fromEthiopian(Math.floor(n / 13), (n % 13) + 1, 1) : `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}-01`;

export type Unit = "day" | "week" | "month";
/** First day of the week (Monday) or month that a day is in. */
export function startOf(day: string, unit: Unit, lang: Lang) {
  if (unit === "month") return firstOf(monthOf(day, lang), lang);
  return unit === "week" ? addDays(day, -((utc(day).getUTCDay() + 6) % 7)) : day;
}
export const nextMonth = (day: string, lang: Lang) => firstOf(monthOf(day, lang) + 1, lang);

/** The dates people ask for most: name, first day, last day. */
export function ranges(lang: Lang): ["Today" | "This week" | "This month" | "Last month" | "This year", string, string][] {
  const now = today(), month = startOf(now, "month", lang), lastMonth = startOf(addDays(month, -1), "month", lang);
  return [
    ["Today", now, now], ["This week", startOf(now, "week", lang), now], ["This month", month, now],
    ["Last month", lastMonth, addDays(month, -1)], ["This year", lang === "am" ? fromEthiopian(ethiopian(now).year, 1, 1) : `${now.slice(0, 4)}-01-01`, now],
  ];
}

/** The dates to compare with: the same days of the week, month or year before, or else the days just before. */
export function before(from: string, to: string, lang: Lang): [string, string] {
  const n = daysBetween(from, to) + 1;
  if (from === startOf(from, "month", lang) && n > 1) {
    const a = monthOf(from, lang), z = monthOf(to, lang);
    let back = z - a + 1;
    if (lang === "am" && back === 1 && a % 13 === 0) back = 2; // a full month is not compared with the few days of Pagume
    const last = addDays(firstOf(z - back + 1, lang), -1), same = addDays(firstOf(z - back, lang), daysBetween(firstOf(z, lang), to));
    return [firstOf(a - back, lang), addDays(to, 1) === nextMonth(to, lang) || same > last ? last : same];
  }
  const back = n <= 7 && from === startOf(from, "week", lang) && n > 1 ? 7 : n;
  return [addDays(from, -back), addDays(to, -back)];
}

const days = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }), months = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
export function showMonth(day: string, lang: Lang) {
  if (lang === "en") return months.format(utc(day));
  const e = ethiopian(day);
  return `${monthNames.amharic[e.month - 1]} ${e.year}`;
}
export function showDay(day: string, lang: Lang) {
  if (lang === "en") return days.format(utc(day));
  const e = ethiopian(day);
  return `${monthNames.amharic[e.month - 1]} ${e.day} ${e.year}`;
}
