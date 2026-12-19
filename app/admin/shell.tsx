import Link from "next/link";
import type { ReactNode } from "react";
import { LangSwitch } from "@/components/words";
import { getWords } from "@/lib/lang";
import { SHOP } from "@/lib/products";
import { LABEL, NEXT, STATUSES, type Status } from "@/lib/status";
import { setSamples, setStatus, setVisible } from "./actions";
import { ActionForm, ConnectBot, LogoutForm } from "./client";
import css from "./admin.module.css";

const PAGES = { Orders: "/admin", Inventory: "/admin/inventory", Expenses: "/admin/expenses", Reports: "/admin/reports" };

// Drawn for the bar at the bottom of the Telegram app.
const ICONS: Record<keyof typeof PAGES, string> = {
  Orders: "M6 8h12l1 12H5L6 8Zm3 0V7a3 3 0 0 1 6 0v1", Inventory: "M4 8l8-4 8 4v8l-8 4-8-4V8Zm0 0 8 4 8-4M12 12v8",
  Expenses: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6", Reports: "M4 20h16M7 16v-5M12 16V6M17 16v-8",
};

/** The frame around every admin page. Each page checks the sign-in itself. */
export async function Shell({ page, title, button, children }: { page?: keyof typeof PAGES; title: string; button?: ReactNode; children: ReactNode }) {
  const { t } = await getWords();
  return (
    <main className={css.page}>
      <div className={css.bar}>
        <b>{SHOP.name}</b>
        <nav className={css.main} aria-label={t("Admin pages")}>
          {Object.entries(PAGES).map(([name, href]) => <Link key={name} href={href} aria-current={name === page ? "page" : undefined}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name as keyof typeof PAGES]} /></svg>{t(name as keyof typeof PAGES)}</Link>)}
        </nav>
        <div className={css.links}><LangSwitch /><Link href="/">{t("View shop")}</Link><LogoutForm /></div>
      </div>
      <ConnectBot />
      <div className={css.top}><h1>{title}</h1>{button}</div>
      {children}
      {page && <p className={`${css.foot} ${css.noprint}`}><Link href="/admin/telegram">{t("Telegram accounts")}</Link></p>}
    </main>
  );
}

/** A small photo of an ordered item. Opens the full one. */
export const Pic = async ({ id, name }: { id?: number; name: string }) => id ? <a className={css.pic} href={`/admin/photo/${id}`} target="_blank" rel="noreferrer"><img src={`/admin/photo/${id}`} alt={(await getWords()).t("Photo of {name}", { name })} loading="lazy" /></a> : null;

export const Badge = async ({ status }: { status: Status }) => <span className={css.badge} data-status={status}>{(await getWords()).t(LABEL[status])}</span>;

/** One button for the usual next step. All the others are on the order's own page. */
export async function NextStep({ id, status }: { id: number; status: Status }) {
  const next = NEXT[status];
  return next && (
    <ActionForm action={setStatus}>
      <input type="hidden" name="id" value={id} />
      <button className={css.soft} name="status" value={next[0]}>{(await getWords()).t(next[1])}</button>
    </ActionForm>
  );
}

export async function StatusButtons({ id, status }: { id: number; status: Status }) {
  const { t } = await getWords();
  return (
    <ActionForm action={setStatus} className={css.status} ask={status === "cancelled" ? undefined : { cancelled: t("Cancel this order? Pieces from your inventory go back into stock.") }}>
      <input type="hidden" name="id" value={id} />
      {STATUSES.map((s) => <button key={s} name="status" value={s} aria-pressed={s === status}>{t(LABEL[s])}</button>)}
    </ActionForm>
  );
}

/** The label that shows, and changes, whether customers can see something. Without an id it is for the sample products. */
export async function ShopSwitch({ id, name, on }: { id?: number; name: string; on: boolean }) {
  const { t } = await getWords();
  return (
    <ActionForm action={id ? setVisible : setSamples} className={css.switch}>
      {id && <input type="hidden" name="id" value={id} />}
      <button role="switch" aria-checked={on} aria-label={t("Show {name} in the shop", { name })} name="visible" value={on ? "no" : "yes"}><i />{on ? t("In the shop") : t("Hidden")}</button>
    </ActionForm>
  );
}

/** Name and amount pairs. A total gets a line above it. */
export function Amounts({ rows }: { rows: ([string, string] | [string, string, "total" | "bad"])[] }) {
  return <dl className={css.amounts}>{rows.map(([name, value, kind]) => <div key={name} data-kind={kind}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}
