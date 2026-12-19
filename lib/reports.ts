import "server-only";
import { z } from "zod";
import { query, UserError } from "./db";
import { addDays, daysBetween, nextMonth, startOf, type Unit } from "./dates";
import { cost, pastDay } from "./inventory";
import { SHOP } from "./products";
import { EXPENSE_KINDS, type ExpenseKind } from "./status";

export type Expense = { id: number; day: string; kind: ExpenseKind; amount: number; note: string };
const EXPENSE = "select id, day::text as day, kind, amount::float8 as amount, note from expenses";
export const listExpenses = (from: string, to: string) => query<Expense>(`${EXPENSE} where expenses.day between $1::date and $2::date order by expenses.day desc, id desc`, [from, to]);
export const getExpense = async (id: number) => (await query<Expense>(`${EXPENSE} where id = $1`, [id])).at(0);
const NewExpense = z.object({
  day: pastDay, kind: z.enum(Object.keys(EXPENSE_KINDS) as ExpenseKind[], "Choose a type."), amount: cost.refine((v) => v >= 0.01, "Enter the amount."),
  note: z.string().trim().min(2, "Write what it was for.").max(200, "That note is too long."),
});
export async function addExpense(raw: unknown) {
  const e = NewExpense.parse(raw);
  await query("insert into expenses (day, kind, amount, note) values ($1, $2, $3, $4)", [e.day, e.kind, e.amount, e.note]);
}
export async function editExpense(id: number, raw: unknown) {
  const e = NewExpense.parse(raw);
  if (!(await query("update expenses set day = $2, kind = $3, amount = $4, note = $5 where id = $1 returning id", [id, e.day, e.kind, e.amount, e.note])).length) throw new UserError("That expense no longer exists.");
}
export const deleteExpense = (id: number) => query("delete from expenses where id = $1", [id]);

/* A sale counts on the day it is delivered. Tax is in two different sums on purpose: inside the
   cost of what was sold (for profit), and on the day it was paid (taxPaid). */
const ZERO = {
  orders: 0, pieces: 0, sales: 0, itemCost: 0, shipping: 0, tax: 0, missing: 0, // delivered orders
  received: 0, // customer payments less refunds
  taxStock: 0, taxOrders: 0, taxOther: 0, // paid in the period
  expenses: 0, loss: 0, // other costs, and stock written off
  stockIn: 0, stockQty: 0, stockValue: 0, // the last two are what is left at the end of the period
};
type Sums = typeof ZERO;
export type Period = Sums & { from: string; to: string };
export const profit = (s: Sums) => s.sales - s.itemCost - s.shipping - s.tax - s.expenses - s.loss;
export const taxPaid = (s: Sums) => s.taxStock + s.taxOrders + s.taxOther;

const day = (column: string) => `(${column} at time zone '${SHOP.timeZone}')::date`;
const within = (d: string) => `${d} between $1::date and $2::date`;
const VALUE = "qty * (unit_cost + unit_shipping + unit_tax)";
type DayRow = { day: string } & Partial<Sums>;

export async function report(from: string, to: string, unit: Unit, lang: "en" | "am") {
  const range = [from, to];
  const [sales, payments, moves, orderTax, expenses, top, [start], kinds, methods] = await Promise.all([
    query<DayRow>(`select ${day("o.delivered_at")}::text as day, count(*)::int as orders, sum(o.total)::float8 as sales,
        sum((select sum((l->>'n')::int) from jsonb_array_elements(o.lines) l))::int as pieces,
        sum(coalesce(o.item_cost, 0) + st.c)::float8 as "itemCost", sum(coalesce(o.shipping_cost, 0) + st.s)::float8 as shipping, sum(coalesce(o.tax_cost, 0) + st.t)::float8 as tax,
        (count(*) filter (where o.item_cost is null and exists (select 1 from jsonb_array_elements(o.lines) l where l->>'sizeId' is null)))::int as missing
      from orders o cross join lateral (select coalesce(-sum(qty * unit_cost), 0) as c, coalesce(-sum(qty * unit_shipping), 0) as s, coalesce(-sum(qty * unit_tax), 0) as t from stock_moves where order_id = o.id) st
      where o.status = 'delivered' and ${within(day("o.delivered_at"))} group by 1`, range),
    query<DayRow>(`select ${day("at")}::text as day, sum(amount)::float8 as received from payments where ${within(day("at"))} group by 1`, range),
    query<DayRow>(`select ${day("at")}::text as day, sum(qty)::int as "stockQty", sum(${VALUE})::float8 as "stockValue",
        coalesce(sum(qty) filter (where kind = 'receive'), 0)::int as "stockIn", coalesce(sum(qty * unit_tax) filter (where kind = 'receive'), 0)::float8 as "taxStock",
        coalesce(-sum(${VALUE}) filter (where kind = 'adjust'), 0)::float8 as loss
      from stock_moves where ${within(day("at"))} group by 1`, range),
    query<DayRow>(`select ${day("coalesce(ordered_at, created_at)")}::text as day, sum(tax_cost)::float8 as "taxOrders" from orders
      where status <> 'cancelled' and tax_cost > 0 and ${within(day("coalesce(ordered_at, created_at)"))} group by 1`, range),
    query<DayRow>(`select e.day::text as day, sum(amount)::float8 as expenses, coalesce(sum(amount) filter (where kind = 'tax'), 0)::float8 as "taxOther" from expenses e where ${within("e.day")} group by e.day`, range),
    query<{ name: string; pieces: number; sales: number }>(`select l->>'name' as name, sum((l->>'n')::int)::int as pieces, sum((l->>'n')::int * (l->>'price')::int)::float8 as sales
      from orders o cross join jsonb_array_elements(o.lines) l where o.status = 'delivered' and ${within(day("o.delivered_at"))} group by 1 order by 2 desc, 3 desc limit 10`, range),
    query<{ qty: number; value: number }>(`select coalesce(sum(qty), 0)::int as qty, coalesce(sum(${VALUE}), 0)::float8 as value from stock_moves where ${day("at")} < $1::date`, [from]),
    query<{ kind: ExpenseKind; amount: number }>(`select kind, sum(amount)::float8 as amount from expenses e where ${within("e.day")} group by 1 order by 2 desc`, range),
    query<{ method: string; amount: number }>(`select coalesce(nullif(method, ''), 'Other') as method, sum(amount)::float8 as amount from payments where ${within(day("at"))} group by 1 order by 2 desc`, range),
  ]);

  const periods: Period[] = [];
  for (let d = from; d <= to;) {
    const next = unit === "day" ? addDays(d, 1) : unit === "week" ? addDays(startOf(d, "week", lang), 7) : nextMonth(d, lang);
    periods.push({ ...ZERO, from: d, to: next > to ? to : addDays(next, -1) });
    d = next;
  }
  const total: Period = { ...ZERO, from, to, stockQty: start.qty, stockValue: start.value };
  for (const { day: d, ...values } of [...sales, ...payments, ...moves, ...orderTax, ...expenses]) {
    const p = periods.find((x) => d >= x.from && d <= x.to)!;
    for (const k of Object.keys(values) as (keyof Sums)[]) { p[k] += values[k]!; total[k] += values[k]!; }
  }
  let { qty, value } = start;
  for (const p of periods) { p.stockQty = qty += p.stockQty; p.stockValue = value += p.stockValue; }
  return { total, periods, top, kinds, methods };
}

/** Money between the shop and its customers right now. */
export async function owedNow() {
  const [r] = await query<{ owed: number; refunds: number }>(`select coalesce(sum(o.total - p.paid) filter (where o.status <> 'cancelled'), 0)::float8 as owed, coalesce(sum(p.paid) filter (where o.status = 'cancelled'), 0)::float8 as refunds
    from orders o cross join lateral (select coalesce(sum(amount), 0) as paid from payments where order_id = o.id) p`);
  return r;
}

/** Day rows for a month, week rows for half a year, then months. */
export function unitFor(from: string, to: string): Unit {
  const n = daysBetween(from, to);
  return n <= 31 ? "day" : n <= 190 ? "week" : "month";
}
