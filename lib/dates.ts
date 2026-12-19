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

const long = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const month = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
export const showDay = (day: string) => long.format(utc(day));
export const showMonth = (day: string) => month.format(utc(day));
