// Days are written as YYYY-MM-DD and always mean a day in the shop's own time zone.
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

export type Unit = "day" | "week" | "month";
/** First day of the week (Monday) or month that a day is in. */
export function startOf(day: string, unit: Unit) {
  if (unit === "month") return day.slice(0, 8) + "01";
  return unit === "week" ? addDays(day, -((utc(day).getUTCDay() + 6) % 7)) : day;
}

/** The dates people ask for most: name, first day, last day. */
export function ranges(): ["Today" | "This week" | "This month" | "Last month" | "This year", string, string][] {
  const now = today(), month = startOf(now, "month"), lastMonth = startOf(addDays(month, -1), "month");
  return [
    ["Today", now, now], ["This week", startOf(now, "week"), now], ["This month", month, now],
    ["Last month", lastMonth, addDays(month, -1)], ["This year", `${now.slice(0, 4)}-01-01`, now],
  ];
}

/** The dates to compare with: the same days of the week, month or year before, or else the days just before. */
export function before(from: string, to: string): [string, string] {
  const n = daysBetween(from, to) + 1;
  if (from === startOf(from, "month") && n > 1) {
    const at = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1, back = at(to) - at(from) + 1;
    const move = (d: string) => {
      const m = at(d) - back, first = `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-01`, last = addDays(startOf(addDays(first, 32), "month"), -1);
      const same = first.slice(0, 8) + d.slice(8);
      return addDays(d, 1) === startOf(addDays(d, 1), "month") || same > last ? last : same;
    };
    return [startOf(move(from), "month"), move(to)];
  }
  const back = n <= 7 && from === startOf(from, "week") && n > 1 ? 7 : n;
  return [addDays(from, -back), addDays(to, -back)];
}

// Amharic uses the same calendar as the date boxes, with the months in Amharic.
const long = { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" } as const, month = { timeZone: "UTC", month: "long", year: "numeric" } as const;
const days = { en: new Intl.DateTimeFormat("en-GB", long), am: new Intl.DateTimeFormat("am-ET-u-ca-gregory-nu-latn", long) };
const months = { en: new Intl.DateTimeFormat("en-GB", month), am: new Intl.DateTimeFormat("am-ET-u-ca-gregory-nu-latn", month) };
export const showDay = (day: string, lang: "en" | "am" = "en") => days[lang].format(utc(day));
export const showMonth = (day: string, lang: "en" | "am" = "en") => months[lang].format(utc(day));
