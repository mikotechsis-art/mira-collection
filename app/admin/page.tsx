import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminReady, isAdmin } from "@/lib/auth";
import { stockAlerts } from "@/lib/inventory";
import { countOrders, isTodo, listOrders, photoOf, sums, todoCounts } from "@/lib/orders";
import { money, SHOP } from "@/lib/products";
import { LABEL, STATUSES } from "@/lib/status";
import { LoginForm, Refresher } from "./client";
import { Amounts, Badge, br, NextStep, Pic, Shell, when } from "./shell";
import css from "./admin.module.css";

export const metadata: Metadata = { title: "Orders" };

export default async function Orders({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await isAdmin())) {
    return (
      <main className={css.login}>
        <h1>{SHOP.name} admin</h1>
        {adminReady() ? <LoginForm /> : <p>Set ADMIN_PASSWORD to at least 10 characters, then restart the site.</p>}
      </main>
    );
  }
  const { show, q, go } = await searchParams;
  // The bot's buttons open one page. They come through here, so signing in works first.
  if (typeof go === "string" && /^(expenses|(orders|inventory)\/(new|\d{1,9}))$/.test(go)) redirect(`/admin/${go}`);
  const status = STATUSES.find((s) => s === show), todo = isTodo(show) ? show : undefined, search = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const [orders, counts, need, stock] = await Promise.all([listOrders(todo ?? status, search), countOrders(), todoCounts(), stockAlerts()]);
  const todos = [
    { n: need.due, label: "Not fully paid", more: `${br(need.owed)} to collect`, href: "/admin?show=due", on: todo === "due" },
    { n: need.costs, label: "Shein cost missing", more: "Profit is not known yet", href: "/admin?show=costs", on: todo === "costs" },
    { n: need.refund, label: "Money to give back", more: "Cancelled after paying", href: "/admin?show=refund", on: todo === "refund" },
    { n: stock.low, label: "Running low", more: "Items to order again", href: "/admin/inventory?show=low", on: false },
    { n: stock.out, label: "Sold out", more: "Items with no stock", href: "/admin/inventory?show=out", on: false },
  ].filter((t) => t.n || t.on);

  return (
    <Shell page="Orders" title="Orders" button={<div className={css.row}><a className={css.soft} href="/admin/export/orders" download>Download for Excel</a><Link className="btn" href="/admin/orders/new">New order</Link></div>}>
      <Refresher />
      {todos.length > 0 && (
        <nav className={css.todo} aria-label="Needs attention">
          {todos.map((t) => <Link key={t.label} href={t.href} aria-current={t.on ? "page" : undefined}><b>{t.n}</b><span>{t.label}<small>{t.more}</small></span></Link>)}
        </nav>
      )}
      <nav className={css.tabs} aria-label="Filter orders">
        <Link href="/admin" aria-current={!status && !todo ? "page" : undefined}>All {Object.values(counts).reduce((a, b) => a + b, 0)}</Link>
        {STATUSES.map((s) => <Link key={s} href={`/admin?show=${s}`} aria-current={s === status ? "page" : undefined}>{LABEL[s]} {counts[s]}</Link>)}
      </nav>
      <form className={css.search}>
        {(status || todo) && <input type="hidden" name="show" value={status ?? todo} />}
        <input type="search" name="q" key={search} defaultValue={search} placeholder="Name, phone or order number" aria-label="Search orders" />
        <button className={css.soft}>Search</button>
      </form>
      {!orders.length && <p className={css.none}>{search ? "No orders match that search." : status ? `No ${LABEL[status].toLowerCase()} orders.` : todo ? "Nothing left to do here." : "No orders yet. Add one with New order. Orders from the website show up here too."}</p>}
      {orders.map((o) => {
        const s = sums(o);
        return (
          <article key={o.id} className={css.order} data-status={o.status}>
            <div className={css.who}>
              <h2><Link href={`/admin/orders/${o.id}`}>Order {o.id}</Link> <Badge status={o.status} /></h2>
              <small>{when(o.created_at)}{o.source === "website" && ", from the website"}</small>
              <b>{o.name}</b>
              <a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`}>{o.phone}</a>
              {o.lines.map((l, i) => <span key={i} className={css.withpic}><Pic id={photoOf(o, l)} name={l.name} /><span>{l.n} x {l.name}{[l.color, l.size].filter(Boolean).map((x) => `, ${x}`).join("")}</span></span>)}
            </div>
            <Amounts rows={[
              ["Sold for", money(o.total)],
              o.status === "cancelled" ? ["To give back", br(o.paid), o.paid > 0 ? "bad" : "total"] : ["Left to pay", br(o.total - o.paid), o.total > o.paid ? "bad" : "total"],
              ...(o.status === "cancelled" ? [] : [["Profit", s.missing ? "Fill in costs" : br(s.profit), "total"] as [string, string, "total"]]),
            ]} />
            <div className={css.row}><NextStep id={o.id} status={o.status} /><Link className={css.plain} href={`/admin/orders/${o.id}`}>Open order</Link></div>
          </article>
        );
      })}
      {orders.length === 200 && <p className={css.none}>Showing the latest 200 orders. Use the search to find older ones.</p>}
    </Shell>
  );
}
