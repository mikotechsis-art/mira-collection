import Link from "next/link";
import type { ReactNode } from "react";
import { dayOf, showDay } from "@/lib/dates";
import { br, SHOP } from "@/lib/products";
import { LABEL, STATUSES, type Status } from "@/lib/status";
import { logout, setSamples, setStatus, setVisible } from "./actions";
import { ActionForm } from "./client";
import css from "./admin.module.css";

const PAGES = { Orders: "/admin", Inventory: "/admin/inventory", Expenses: "/admin/expenses", Reports: "/admin/reports" };

export { br };
export const when = (d: Date | string) => showDay(dayOf(new Date(d)));

/** The frame around every admin page. Each page checks the sign-in itself. */
export function Shell({ page, title, button, children }: { page: keyof typeof PAGES; title: string; button?: ReactNode; children: ReactNode }) {
  return (
    <main className={css.page}>
      <div className={css.bar}>
        <b>{SHOP.name}</b>
        <nav className={css.main} aria-label="Admin pages">
          {Object.entries(PAGES).map(([name, href]) => <Link key={name} href={href} aria-current={name === page ? "page" : undefined}>{name}</Link>)}
        </nav>
        <div className={css.links}><Link href="/">View shop</Link><form action={logout}><button>Sign out</button></form></div>
      </div>
      <div className={css.top}><h1>{title}</h1>{button}</div>
      {children}
    </main>
  );
}

/** A small photo of an ordered item. Opens the full one. */
export const Pic = ({ id, name }: { id?: number; name: string }) => id ? <a className={css.pic} href={`/admin/photo/${id}`} target="_blank" rel="noreferrer"><img src={`/admin/photo/${id}`} alt={`Photo of ${name}`} loading="lazy" /></a> : null;

export const Badge = ({ status }: { status: Status }) => <span className={css.badge} data-status={status}>{LABEL[status]}</span>;

const NEXT: Partial<Record<Status, [Status, string]>> = { pending: ["ordered", "Mark as ordered"], ordered: ["arrived", "Mark as arrived"], arrived: ["delivered", "Mark as delivered"] };
/** One button for the usual next step. All the others are on the order's own page. */
export function NextStep({ id, status }: { id: number; status: Status }) {
  const next = NEXT[status];
  return next && (
    <ActionForm action={setStatus}>
      <input type="hidden" name="id" value={id} />
      <button className={css.soft} name="status" value={next[0]}>{next[1]}</button>
    </ActionForm>
  );
}

export function StatusButtons({ id, status }: { id: number; status: Status }) {
  return (
    <ActionForm action={setStatus} className={css.status} ask={status === "cancelled" ? undefined : { cancelled: "Cancel this order? Pieces from your inventory go back into stock." }}>
      <input type="hidden" name="id" value={id} />
      {STATUSES.map((s) => <button key={s} name="status" value={s} aria-pressed={s === status}>{LABEL[s]}</button>)}
    </ActionForm>
  );
}

/** The label that shows, and changes, whether customers can see something. Without an id it is for the sample products. */
export function ShopSwitch({ id, name, on }: { id?: number; name: string; on: boolean }) {
  return (
    <ActionForm action={id ? setVisible : setSamples} className={css.switch}>
      {id && <input type="hidden" name="id" value={id} />}
      <button role="switch" aria-checked={on} aria-label={`Show ${name} in the shop`} name="visible" value={on ? "no" : "yes"}><i />{on ? "In the shop" : "Hidden"}</button>
    </ActionForm>
  );
}

/** Name and amount pairs. A total gets a line above it. */
export function Amounts({ rows }: { rows: ([string, string] | [string, string, "total" | "bad"])[] }) {
  return <dl className={css.amounts}>{rows.map(([name, value, kind]) => <div key={name} data-kind={kind}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}
