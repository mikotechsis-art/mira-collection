import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getWords } from "@/lib/lang";
import { before, daysBetween, type Unit } from "@/lib/dates";
import { owedNow, profit, report, taxPaid, unitFor, type Period } from "@/lib/reports";
import { EXPENSE_KINDS } from "@/lib/status";
import { PrintButton } from "../client";
import { DateRange, readRange, type Search } from "../range";
import { Amounts, Shell } from "../shell";
import { SalesChart } from "./chart";
import css from "../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Reports") });
const UNITS = { day: "By day", week: "By week", month: "By month" } as const satisfies Record<Unit, string>;

export default async function Reports({ searchParams }: { searchParams: Search }) {
  await requireAdmin();
  const { t, say, br, day, month, span, lang } = await getWords();
  const asked = await searchParams, { from, to } = readRange(asked, lang), [wasFrom, wasTo] = before(from, to, lang);
  const long = daysBetween(from, to) > 370; // keeps the table readable
  const unit = (Object.keys(UNITS) as Unit[]).find((u) => u === asked.by && !(long && u === "day")) ?? unitFor(from, to);
  const [{ total: s, periods, top, kinds, methods }, { total: was }, owed] = await Promise.all([report(from, to, unit, lang), report(wasFrom, wasTo, "month", lang), owedNow()]);

  const tiles: [string, number, number, ((n: number) => string)?, string?][] = [
    [t("Sales"), s.sales, was.sales], [t("Profit"), profit(s), profit(was), br, s.sales > 0 ? t("{n}% of sales", { n: Math.round((profit(s) / s.sales) * 100) }) : ""],
    [t("Orders delivered"), s.orders, was.orders, String, s.orders ? t("{money} on average", { money: br(s.sales / s.orders) }) : ""], [t("Tax paid"), taxPaid(s), taxPaid(was)],
  ];
  const url = (f: string, u: string, by?: Unit) => `/admin/reports?from=${f}&to=${u}${by ? `&by=${by}` : ""}`;
  const name = (p: Period) => unit === "month" ? month(p.from) : span(p.from, p.to);

  return (
    <Shell page="Reports" title={t("Reports")} button={<div className={css.row}><a className={css.soft} href={`/admin/export/report?from=${from}&to=${to}`} download>{t("Download for Excel")}</a><PrintButton /></div>}>
      <DateRange path="/admin/reports" from={from} to={to} />
      <h2 className={css.heading}>{span(from, to)}</h2>
      {s.missing > 0 && <p className={css.warn}>{t(s.missing === 1 ? "{n} delivered order has no Shein cost filled in, so the real profit is lower than shown." : "{n} delivered orders have no Shein cost filled in, so the real profit is lower than shown.", { n: s.missing })} <Link href="/admin?show=costs">{t("See orders with missing costs")}</Link></p>}

      <ul className={css.tiles}>
        {tiles.map(([label, n, old, show = br, extra]) => <li key={label}><span>{label}</span><b>{show(n)}</b>{extra && <small>{extra}</small>}<small>{old > 0 && n !== old ? t(n > old ? "▲ {n}% more than {old} before" : "▼ {n}% less than {old} before", { n: Math.round(Math.abs(n / old - 1) * 100), old: show(old) }) : t("{old} before", { old: show(old) })}</small></li>)}
      </ul>
      <p className={`note ${css.compare}`}>{t("Before means {dates}.", { dates: span(wasFrom, wasTo) })}</p>
      {periods.length > 1 && periods.some((p) => p.sales || profit(p)) && <SalesChart bars={periods.map((p) => ({ name: name(p), short: unit === "month" ? (lang === "am" ? (periods.length <= 14 ? month(p.from).slice(0, -5) : month(p.from).replace(/^(\S{1,3})\S* 20/, "$1 ")) : month(p.from).replace(/^(...)\S* /, "$1 ")) : day(p.from).slice(0, -5), sales: p.sales, profit: profit(p) }))} />}

      <div className={css.two}>
        <section className={css.card}>
          <h2>{t("Sales and profit")}</h2>
          <p className="note">{t("{orders} delivered, {pieces} sold.", { orders: t(s.orders === 1 ? "{n} order" : "{n} orders", { n: s.orders }), pieces: t(s.pieces === 1 ? "{n} piece" : "{n} pieces", { n: s.pieces }) })}</p>
          <Amounts rows={[[t("Sales"), br(s.sales)], [t("Cost of items sold"), br(-s.itemCost)], [t("Shipping of items sold"), br(-s.shipping)], [t("Tax on items sold"), br(-s.tax)], [t("Other expenses"), br(-s.expenses)], [t("Lost or damaged stock"), br(-s.loss)], [t("Profit"), br(profit(s)), "total"]]} />
        </section>
        <section className={css.card}>
          <h2>{t("Tax paid")}</h2>
          <p className="note">{t("Counted when you paid it, even if the item is not sold yet.")}</p>
          <Amounts rows={[[t("On stock that came in"), br(s.taxStock)], [t("On customer orders"), br(s.taxOrders)], [t("Other tax"), br(s.taxOther)], [t("All tax"), br(taxPaid(s)), "total"]]} />
        </section>
        <section className={css.card}>
          <h2>{t("Inventory")}</h2>
          <p className="note">{t("At the end of {date}.", { date: day(to) })}</p>
          <Amounts rows={[[t("Pieces that came in"), `${s.stockIn}`], [t("Pieces left"), `${s.stockQty}`], [t("What they cost"), br(s.stockValue), "total"]]} />
        </section>
        <section className={css.card}>
          <h2>{t("Customer money")}</h2>
          <Amounts rows={[[t("Received in these dates"), br(s.received), "total"], ...methods.map((m): [string, string] => [t("By {method}", { method: say(m.method) }), br(m.amount)]), [t("Customers owe me today"), br(owed.owed)], [t("I must give back today"), br(owed.refunds)]]} />
        </section>
        {kinds.length > 0 && (
          <section className={css.card}>
            <h2>{t("Other expenses")}</h2>
            <Amounts rows={[...kinds.map((k): [string, string] => [t(EXPENSE_KINDS[k.kind]), br(k.amount)]), [t("All other expenses"), br(s.expenses), "total"]]} />
          </section>
        )}
      </div>

      <div className={css.top}>
        <h2 className={css.heading}>{t(UNITS[unit])}</h2>
        <nav className={css.tabs} aria-label={t("Group by")}>
          {(Object.keys(UNITS) as Unit[]).filter((u) => !(long && u === "day")).map((u) => <Link key={u} href={url(from, to, u)} scroll={false} aria-current={u === unit ? "page" : undefined}>{t(UNITS[u])}</Link>)}
        </nav>
      </div>
      <div className={css.scroll}>
        <table>
          <thead><tr><th>{t("Dates")}</th><th>{t("Pieces sold")}</th><th>{t("Sales")}</th><th>{t("Profit")}</th><th>{t("Tax paid")}</th><th>{t("Received")}</th><th>{t("Came in")}</th><th>{t("Pieces left")}</th><th>{t("Stock cost")}</th></tr></thead>
          <tbody>
            {[...periods].reverse().map((p) => (
              <tr key={p.from}><th scope="row">{name(p)}</th><td>{p.pieces}</td><td>{br(p.sales)}</td><td>{br(profit(p))}</td><td>{br(taxPaid(p))}</td><td>{br(p.received)}</td><td>{p.stockIn}</td><td>{p.stockQty}</td><td>{br(p.stockValue)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><th scope="row">{t("Total")}</th><td>{s.pieces}</td><td>{br(s.sales)}</td><td>{br(profit(s))}</td><td>{br(taxPaid(s))}</td><td>{br(s.received)}</td><td>{s.stockIn}</td><td>{s.stockQty}</td><td>{br(s.stockValue)}</td></tr></tfoot>
        </table>
      </div>

      {top.length > 0 && (
        <>
          <h2 className={css.heading}>{t("Best sellers")}</h2>
          <div className={css.scroll}>
            <table>
              <thead><tr><th>{t("Item")}</th><th>{t("Pieces sold")}</th><th>{t("Sales")}</th></tr></thead>
              <tbody>{top.map((x) => <tr key={x.name}><th scope="row">{x.name}</th><td>{x.pieces}</td><td>{br(x.sales)}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </Shell>
  );
}
