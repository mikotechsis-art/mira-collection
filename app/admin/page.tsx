import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminReady, isAdmin } from "@/lib/auth";
import { stockAlerts } from "@/lib/inventory";
import { getWords } from "@/lib/lang";
import { countOrders, isTodo, listOrders, photoOf, sums, todoCounts } from "@/lib/orders";
import { SHOP } from "@/lib/products";
import { LABEL, STATUSES } from "@/lib/status";
import { LangSwitch } from "@/components/words";
import { LoginForm, Refresher } from "./client";
import { Amounts, Badge, NextStep, Pic, Shell } from "./shell";
import css from "./admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Orders") });

export default async function Orders({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { t, say, br, money, when } = await getWords();
  if (!(await isAdmin())) {
    return (
      <main className={css.login}>
        <LangSwitch />
        <h1>{t("{shop} admin", { shop: SHOP.name })}</h1>
        {adminReady() ? <LoginForm /> : <p>{t("Set ADMIN_PASSWORD to at least 10 characters, then restart the site.")}</p>}
      </main>
    );
  }
  const { show, q, go } = await searchParams;
  // The bot's buttons open one page. They come through here, so signing in works first.
  if (typeof go === "string" && /^(expenses|(orders|inventory)\/(new|\d{1,9}))$/.test(go)) redirect(`/admin/${go}`);
  const status = STATUSES.find((s) => s === show), todo = isTodo(show) ? show : undefined, search = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const [orders, counts, need, stock] = await Promise.all([listOrders(todo ?? status, search), countOrders(), todoCounts(), stockAlerts()]);
  const todos = [
    { n: need.due, label: t("Not fully paid"), more: t("{money} to collect", { money: br(need.owed) }), href: "/admin?show=due", on: todo === "due" },
    { n: need.costs, label: t("Shein cost missing"), more: t("Profit is not known yet"), href: "/admin?show=costs", on: todo === "costs" },
    { n: need.refund, label: t("Money to give back"), more: t("Cancelled after paying"), href: "/admin?show=refund", on: todo === "refund" },
    { n: stock.low, label: t("Running low"), more: t("Items to order again"), href: "/admin/inventory?show=low", on: false },
    { n: stock.out, label: t("Sold out"), more: t("Items with no stock"), href: "/admin/inventory?show=out", on: false },
  ].filter((x) => x.n || x.on);

  return (
    <Shell page="Orders" title={t("Orders")} button={<div className={css.row}><a className={css.soft} href="/admin/export/orders" download>{t("Download for Excel")}</a><Link className="btn" href="/admin/orders/new">{t("New order")}</Link></div>}>
      <Refresher />
      {todos.length > 0 && (
        <nav className={css.todo} aria-label={t("Needs attention")}>
          {todos.map((x) => <Link key={x.label} href={x.href} aria-current={x.on ? "page" : undefined}><b>{x.n}</b><span>{x.label}<small>{x.more}</small></span></Link>)}
        </nav>
      )}
      <nav className={css.tabs} aria-label={t("Filter orders")}>
        <Link href="/admin" aria-current={!status && !todo ? "page" : undefined}>{t("All")} {Object.values(counts).reduce((a, b) => a + b, 0)}</Link>
        {STATUSES.map((s) => <Link key={s} href={`/admin?show=${s}`} aria-current={s === status ? "page" : undefined}>{t(LABEL[s])} {counts[s]}</Link>)}
      </nav>
      <form className={css.search}>
        {(status || todo) && <input type="hidden" name="show" value={status ?? todo} />}
        <input type="search" name="q" key={search} defaultValue={search} placeholder={t("Name, phone or order number")} aria-label={t("Search orders")} />
        <button className={css.soft}>{t("Search")}</button>
      </form>
      {!orders.length && <p className={css.none}>{t(search ? "No orders match that search." : status ? "No orders with this status." : todo ? "Nothing left to do here." : "No orders yet. Add one with New order. Orders from the website show up here too.")}</p>}
      {orders.map((o) => {
        const s = sums(o);
        return (
          <article key={o.id} className={css.order} data-status={o.status}>
            <div className={css.who}>
              <h2><Link href={`/admin/orders/${o.id}`}>{t("Order {n}", { n: o.id })}</Link> <Badge status={o.status} /></h2>
              <small>{when(o.created_at)}{o.source === "website" && `, ${t("from the website")}`}</small>
              <b>{o.name}</b>
              <a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`}>{o.phone}</a>
              {o.lines.map((l, i) => <span key={i} className={css.withpic}><Pic id={photoOf(o, l)} name={l.name} /><span>{l.n} x {l.name}{[l.color && say(l.color), l.size].filter(Boolean).map((x) => `, ${x}`).join("")}</span></span>)}
            </div>
            <Amounts rows={[
              [t("Sold for"), money(o.total)],
              o.status === "cancelled" ? [t("To give back"), br(o.paid), o.paid > 0 ? "bad" : "total"] : [t("Left to pay"), br(o.total - o.paid), o.total > o.paid ? "bad" : "total"],
              ...(o.status === "cancelled" ? [] : [[t("Profit"), s.missing ? t("Fill in costs") : br(s.profit), "total"] as [string, string, "total"]]),
            ]} />
            <div className={css.row}><NextStep id={o.id} status={o.status} /><Link className={css.plain} href={`/admin/orders/${o.id}`}>{t("Open order")}</Link></div>
          </article>
        );
      })}
      {orders.length === 200 && <p className={css.none}>{t("Showing the latest 200 orders. Use the search to find older ones.")}</p>}
    </Shell>
  );
}
