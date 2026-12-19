import type { Metadata } from "next";
import Link from "next/link";
import { adminReady, isAdmin } from "@/lib/auth";
import { countOrders, listOrders, sums } from "@/lib/orders";
import { money, SHOP } from "@/lib/products";
import { LABEL, STATUSES } from "@/lib/status";
import { LoginForm, Refresher } from "./client";
import { Amounts, br, Shell, StatusButtons, when } from "./shell";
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
  const { show, q } = await searchParams;
  const status = STATUSES.find((s) => s === show), search = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const [orders, counts] = await Promise.all([listOrders(status, search), countOrders()]);

  return (
    <Shell page="Orders" title="Orders" button={<Link className="btn" href="/admin/orders/new">New order</Link>}>
      <Refresher />
      <nav className={css.tabs} aria-label="Filter orders">
        <Link href="/admin" aria-current={!status ? "page" : undefined}>All {Object.values(counts).reduce((a, b) => a + b, 0)}</Link>
        {STATUSES.map((s) => <Link key={s} href={`/admin?show=${s}`} aria-current={s === status ? "page" : undefined}>{LABEL[s]} {counts[s]}</Link>)}
      </nav>
      <form className={css.search}>
        {status && <input type="hidden" name="show" value={status} />}
        <input type="search" name="q" key={search} defaultValue={search} placeholder="Name, phone or order number" aria-label="Search orders" />
        <button className={css.soft}>Search</button>
      </form>
      {!orders.length && <p className={css.none}>{search ? "No orders match that search." : status ? `No ${LABEL[status].toLowerCase()} orders.` : "No orders yet. Add one with New order. Orders from the website show up here too."}</p>}
      {orders.map((o) => {
        const s = sums(o);
        return (
          <article key={o.id} className={css.order} data-status={o.status}>
            <div className={css.who}>
              <h2><Link href={`/admin/orders/${o.id}`}>Order {o.id}</Link></h2>
              <small>{when(o.created_at)}{o.source === "website" && ", from the website"}</small>
              <b>{o.name}</b>
              <a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`}>{o.phone}</a>
              {o.lines.map((l, i) => <span key={i}>{l.n} x {l.name}{[l.color, l.size].filter(Boolean).map((x) => `, ${x}`).join("")}</span>)}
            </div>
            <Amounts rows={[
              ["Sold for", money(o.total)],
              ["Paid so far", br(o.paid)],
              o.status === "cancelled" ? ["To give back", br(o.paid), o.paid > 0 ? "bad" : "total"] : ["Left to pay", br(o.total - o.paid), o.total > o.paid ? "bad" : "total"],
              ...(o.status === "cancelled" ? [] : [["Profit", s.missing ? "Fill in costs" : br(s.profit), "total"] as [string, string, "total"]]),
            ]} />
            <StatusButtons id={o.id} status={o.status} />
          </article>
        );
      })}
      {orders.length === 200 && <p className={css.none}>Showing the latest 200 orders. Use the search to find older ones.</p>}
    </Shell>
  );
}
