import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { before, daysBetween, showDay, showMonth, type Unit } from "@/lib/dates";
import { owedNow, profit, report, taxPaid, unitFor, type Period } from "@/lib/reports";
import { EXPENSE_KINDS } from "@/lib/status";
import { PrintButton } from "../client";
import { DateRange, readRange, type Search } from "../range";
import { Amounts, br, Shell } from "../shell";
import { SalesChart } from "./chart";
import css from "../admin.module.css";

export const metadata: Metadata = { title: "Reports" };
const UNITS: Record<Unit, string> = { day: "By day", week: "By week", month: "By month" };

export default async function Reports({ searchParams }: { searchParams: Search }) {
  await requireAdmin();
  const asked = await searchParams, { from, to } = readRange(asked), [wasFrom, wasTo] = before(from, to);
  const long = daysBetween(from, to) > 370; // keeps the table readable
  const unit = (Object.keys(UNITS) as Unit[]).find((u) => u === asked.by && !(long && u === "day")) ?? unitFor(from, to);
  const [{ total: t, periods, top, kinds, methods }, { total: was }, owed] = await Promise.all([report(from, to, unit), report(wasFrom, wasTo, "month"), owedNow()]);

  const tiles: [string, number, number, ((n: number) => string)?, string?][] = [
    ["Sales", t.sales, was.sales], ["Profit", profit(t), profit(was), br, t.sales > 0 ? `${Math.round((profit(t) / t.sales) * 100)}% of sales` : ""],
    ["Orders delivered", t.orders, was.orders, String, t.orders ? `${br(t.sales / t.orders)} on average` : ""], ["Tax paid", taxPaid(t), taxPaid(was)],
  ];
  const url = (f: string, u: string, by?: Unit) => `/admin/reports?from=${f}&to=${u}${by ? `&by=${by}` : ""}`;
  const name = (p: Period) => unit === "month" ? showMonth(p.from) : p.from === p.to ? showDay(p.from) : `${showDay(p.from)} to ${showDay(p.to)}`;

  return (
    <Shell page="Reports" title="Reports" button={<div className={css.row}><a className={css.soft} href={`/admin/export/report?from=${from}&to=${to}`} download>Download for Excel</a><PrintButton /></div>}>
      <DateRange path="/admin/reports" from={from} to={to} />
      <h2 className={css.heading}>{from === to ? showDay(from) : `${showDay(from)} to ${showDay(to)}`}</h2>
      {t.missing > 0 && <p className={css.warn}>{t.missing === 1 ? "1 delivered order has" : `${t.missing} delivered orders have`} no Shein cost filled in, so the real profit is lower than shown. <Link href="/admin?show=costs">See orders with missing costs</Link></p>}

      <ul className={css.tiles}>
        {tiles.map(([label, n, old, show = br, extra]) => <li key={label}><span>{label}</span><b>{show(n)}</b>{extra && <small>{extra}</small>}<small>{old > 0 && n !== old ? `${n > old ? "▲" : "▼"} ${Math.round(Math.abs(n / old - 1) * 100)}% ${n > old ? "more" : "less"} than ${show(old)} before` : `${show(old)} before`}</small></li>)}
      </ul>
      <p className={`note ${css.compare}`}>Before means {wasFrom === wasTo ? showDay(wasFrom) : `${showDay(wasFrom)} to ${showDay(wasTo)}`}.</p>
      {periods.length > 1 && periods.some((p) => p.sales || profit(p)) && <SalesChart bars={periods.map((p) => ({ name: name(p), short: unit === "month" ? showMonth(p.from).replace(/^(...)\S* /, "$1 ") : showDay(p.from).slice(0, -5), sales: p.sales, profit: profit(p) }))} />}

      <div className={css.two}>
        <section className={css.card}>
          <h2>Sales and profit</h2>
          <p className="note">{t.orders} {t.orders === 1 ? "order" : "orders"} delivered, {t.pieces} {t.pieces === 1 ? "piece" : "pieces"} sold.</p>
          <Amounts rows={[["Sales", br(t.sales)], ["Cost of items sold", br(-t.itemCost)], ["Shipping of items sold", br(-t.shipping)], ["Tax on items sold", br(-t.tax)], ["Other expenses", br(-t.expenses)], ["Lost or damaged stock", br(-t.loss)], ["Profit", br(profit(t)), "total"]]} />
        </section>
        <section className={css.card}>
          <h2>Tax paid</h2>
          <p className="note">Counted when you paid it, even if the item is not sold yet.</p>
          <Amounts rows={[["On stock that came in", br(t.taxStock)], ["On customer orders", br(t.taxOrders)], ["Other tax", br(t.taxOther)], ["All tax", br(taxPaid(t)), "total"]]} />
        </section>
        <section className={css.card}>
          <h2>Inventory</h2>
          <p className="note">At the end of {showDay(to)}.</p>
          <Amounts rows={[["Pieces that came in", `${t.stockIn}`], ["Pieces left", `${t.stockQty}`], ["What they cost", br(t.stockValue), "total"]]} />
        </section>
        <section className={css.card}>
          <h2>Customer money</h2>
          <Amounts rows={[["Received in these dates", br(t.received), "total"], ...methods.map((m): [string, string] => [`By ${m.method}`, br(m.amount)]), ["Customers owe me today", br(owed.owed)], ["I must give back today", br(owed.refunds)]]} />
        </section>
        {kinds.length > 0 && (
          <section className={css.card}>
            <h2>Other expenses</h2>
            <Amounts rows={[...kinds.map((k): [string, string] => [EXPENSE_KINDS[k.kind], br(k.amount)]), ["All other expenses", br(t.expenses), "total"]]} />
          </section>
        )}
      </div>

      <div className={css.top}>
        <h2 className={css.heading}>{UNITS[unit]}</h2>
        <nav className={css.tabs} aria-label="Group by">
          {(Object.keys(UNITS) as Unit[]).filter((u) => !(long && u === "day")).map((u) => <Link key={u} href={url(from, to, u)} scroll={false} aria-current={u === unit ? "page" : undefined}>{UNITS[u]}</Link>)}
        </nav>
      </div>
      <div className={css.scroll}>
        <table>
          <thead><tr><th>Dates</th><th>Pieces sold</th><th>Sales</th><th>Profit</th><th>Tax paid</th><th>Received</th><th>Came in</th><th>Pieces left</th><th>Stock cost</th></tr></thead>
          <tbody>
            {[...periods].reverse().map((p) => (
              <tr key={p.from}><th scope="row">{name(p)}</th><td>{p.pieces}</td><td>{br(p.sales)}</td><td>{br(profit(p))}</td><td>{br(taxPaid(p))}</td><td>{br(p.received)}</td><td>{p.stockIn}</td><td>{p.stockQty}</td><td>{br(p.stockValue)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><th scope="row">Total</th><td>{t.pieces}</td><td>{br(t.sales)}</td><td>{br(profit(t))}</td><td>{br(taxPaid(t))}</td><td>{br(t.received)}</td><td>{t.stockIn}</td><td>{t.stockQty}</td><td>{br(t.stockValue)}</td></tr></tfoot>
        </table>
      </div>

      {top.length > 0 && (
        <>
          <h2 className={css.heading}>Best sellers</h2>
          <div className={css.scroll}>
            <table>
              <thead><tr><th>Item</th><th>Pieces sold</th><th>Sales</th></tr></thead>
              <tbody>{top.map((x) => <tr key={x.name}><th scope="row">{x.name}</th><td>{x.pieces}</td><td>{br(x.sales)}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </Shell>
  );
}
