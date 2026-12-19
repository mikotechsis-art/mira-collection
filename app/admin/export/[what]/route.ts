import { isAdmin } from "@/lib/auth";
import { dayOf, today } from "@/lib/dates";
import { listItems } from "@/lib/inventory";
import { listOrders, sums } from "@/lib/orders";
import { listExpenses, profit, report, taxPaid, unitFor } from "@/lib/reports";
import { EXPENSE_KINDS, LABEL } from "@/lib/status";
import { readRange } from "../../range";

type Cell = string | number | null;
const round = (n: number) => Math.round(n * 100) / 100;
const day = (d: Date | null) => (d ? dayOf(new Date(d)) : "");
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

async function table(what: string, from: string, to: string): Promise<Cell[][] | null> {
  if (what === "orders") {
    const orders = await listOrders(undefined, "", null);
    return [["Order", "Order date", "Status", "Delivered", "From", "Customer", "Phone", "Address", "Items", "Discount", "Delivery fee", "Total", "Paid", "Left to pay", "Item cost", "Shipping cost", "Tax", "Profit", "Note"],
      ...orders.map((o) => {
        const s = sums(o), off = o.status === "cancelled";
        return [o.id, day(o.created_at), LABEL[o.status], day(o.delivered_at), o.source === "website" ? "Website" : "Shop", o.name, phone(o.phone), o.address,
          o.lines.map((l) => `${l.n} x ${[l.name, l.color, l.size].filter(Boolean).join(", ")}`).join("; "), o.discount, o.delivery_fee, o.total, o.paid, off ? 0 : round(o.total - o.paid),
          round(s.item), round(s.shipping), round(s.tax), off || s.missing ? null : round(s.profit), o.note];
      })];
  }
  if (what === "inventory") {
    const items = [...await listItems(), ...await listItems("", true)];
    return [["Item", "Category", "In use", "In the shop", "Pieces", "Sizes", "Cost each", "Shipping each", "Tax each", "Selling price", "Stock cost", "Sold", "Sold for", "Shein link"],
      ...items.map((i) => [i.name, i.category, i.archived ? "Archived" : "Yes", i.visible ? "Yes" : "Hidden", i.qty, i.sizes.filter((s) => s.qty).map((s) => `${s.size}: ${s.qty}`).join("; "),
        round(i.unit_cost), round(i.unit_shipping), round(i.unit_tax), i.price, round(i.value), i.sold, i.sold_for, i.link])];
  }
  if (what === "expenses") return [["Date", "Type", "What it was for", "Amount"], ...(await listExpenses(from, to)).map((e) => [e.day, EXPENSE_KINDS[e.kind], e.note, e.amount])];
  if (what === "report") {
    const { total, periods } = await report(from, to, unitFor(from, to));
    return [["From", "To", "Orders delivered", "Pieces sold", "Sales", "Item cost", "Shipping", "Tax on items sold", "Expenses", "Lost or damaged", "Profit", "Tax paid", "Received from customers", "Pieces that came in", "Pieces left", "Stock cost"],
      ...[...periods, total].map((p, i) => [i === periods.length ? `Total ${p.from}` : p.from, p.to, p.orders, p.pieces, ...[p.sales, p.itemCost, p.shipping, p.tax, p.expenses, p.loss, profit(p), taxPaid(p), p.received].map(round), p.stockIn, p.stockQty, round(p.stockValue)])];
  }
  return null;
}

export async function GET(request: Request, { params }: { params: Promise<{ what: string }> }) {
  if (!(await isAdmin())) return new Response("Sign in first.", { status: 401 });
  const { what } = await params, { from, to } = readRange(Object.fromEntries(new URL(request.url).searchParams));
  const rows = await table(what, from, to);
  if (!rows) return new Response("Nothing to download here.", { status: 404 });
  const name = what === "orders" || what === "inventory" ? `${what}-${today()}` : `${what}-${from}-to-${to}`;
  // The mark at the start tells Excel the file can have Amharic in it.
  return new Response("\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "no-store" },
  });
}
