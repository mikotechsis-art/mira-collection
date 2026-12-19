import "server-only";
import { dayOf, today } from "./dates";
import { listItems } from "./inventory";
import { listOrders, sums } from "./orders";
import { listExpenses, profit, report, taxPaid, unitFor } from "./reports";
import { EXPENSE_KINDS, LABEL } from "./status";
import type { Words } from "./datewords";
import type { Key } from "./words";

type Cell = string | number | null;
const round = (n: number) => Math.round(n * 100) / 100;
/** Spaces keep Excel from dropping the 0 at the start. +251 numbers are written the local way. */
const phone = (p: string) => {
  const digits = p.replace(/\D/g, "").replace(/^251(?=\d{9}$)/, "0");
  return /^0\d{9}$/.test(digits) ? digits.replace(/^(\d{4})(\d{3})/, "$1 $2 ") : p;
};

/** Customers type some of this text, so it must never run as a formula in Excel. */
function cell(v: Cell) {
  if (typeof v === "number" || v === null) return v ?? "";
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

async function table(what: string, from: string, to: string, { t, say, day: words, lang }: Words): Promise<Cell[][] | null> {
  /** English: 2026-12-19, which Excel sorts. Amharic: the Ethiopian date in words, because Excel would read its numbers as another calendar. */
  const date = (d: string) => (lang === "am" ? words(d) : d), day = (d: Date | null) => (d ? date(dayOf(new Date(d))) : "");
  const heads = (...names: Key[]) => names.map((n) => t(n));
  if (what === "orders") {
    const orders = await listOrders(undefined, "", null);
    return [heads("Order", "Order date", "Status", "Delivered", "From", "Customer", "Phone", "Address", "Items", "Discount", "Delivery fee", "Total", "Paid", "Left to pay", "Item cost", "Shipping cost", "Tax", "Profit", "Note"),
      ...orders.map((o) => {
        const s = sums(o), off = o.status === "cancelled";
        return [o.id, day(o.created_at), t(LABEL[o.status]), day(o.delivered_at), o.source === "website" ? t("Website") : t("Shop"), o.name, phone(o.phone), o.address,
          o.lines.map((l) => `${l.n} x ${[l.name, l.color && say(l.color), l.size].filter(Boolean).join(", ")}`).join("; "), o.discount, o.delivery_fee, o.total, o.paid, off ? 0 : round(o.total - o.paid),
          round(s.item), round(s.shipping), round(s.tax), off || s.missing ? null : round(s.profit), o.note];
      })];
  }
  if (what === "inventory") {
    const items = [...await listItems(), ...await listItems("", true)];
    return [heads("Item", "Category", "In use", "In the shop", "Pieces", "Sizes", "Cost each", "Shipping each", "Tax each", "Selling price", "Stock cost", "Sold", "Sold for", "Shein link"),
      ...items.map((i) => [i.name, i.category, i.archived ? t("Archived") : t("Yes"), i.visible ? t("Yes") : t("Hidden"), i.qty, i.sizes.filter((s) => s.qty).map((s) => `${s.size}: ${s.qty}`).join("; "),
        round(i.unit_cost), round(i.unit_shipping), round(i.unit_tax), i.price, round(i.value), i.sold, i.sold_for, i.link])];
  }
  if (what === "expenses") return [heads("Date", "Type", "What it was for", "Amount"), ...(await listExpenses(from, to)).map((e) => [date(e.day), t(EXPENSE_KINDS[e.kind]), e.note, e.amount])];
  if (what === "report") {
    const { total, periods } = await report(from, to, unitFor(from, to), lang);
    return [heads("From", "To", "Orders delivered", "Pieces sold", "Sales", "Item cost", "Shipping", "Tax on items sold", "Expenses", "Lost or damaged", "Profit", "Tax paid", "Received from customers", "Pieces that came in", "Pieces left", "Stock cost"),
      ...[...periods, total].map((p, i) => [i === periods.length ? t("Total {day}", { day: date(p.from) }) : date(p.from), date(p.to), p.orders, p.pieces, ...[p.sales, p.itemCost, p.shipping, p.tax, p.expenses, p.loss, profit(p), taxPaid(p), p.received].map(round), p.stockIn, p.stockQty, round(p.stockValue)])];
  }
  return null;
}

/** One file for Excel, or null when there is no such file. */
export async function exportFile(what: string, from: string, to: string, w: Words) {
  const rows = await table(what, from, to, w);
  if (!rows) return null;
  const name = what === "orders" || what === "inventory" ? `${what}-${today()}` : `${what}-${from}-to-${to}`;
  // The mark at the start tells Excel the file can have Amharic in it.
  return { name: `${name}.csv`, body: "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") };
}
