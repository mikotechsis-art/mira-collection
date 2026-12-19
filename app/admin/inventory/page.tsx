import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getWords } from "@/lib/lang";
import { listItems, type Item } from "@/lib/inventory";
import { samplesShown } from "@/lib/shop";
import { Shell, ShopSwitch } from "../shell";
import css from "../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Inventory") });

export default async function Inventory({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const { t, rich, br, money } = await getWords();
  const { q, show, category } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 80) : "", archived = show === "archived";
  const [all, samples] = await Promise.all([listItems("", archived), samplesShown()]);
  const isLow = (i: Item) => i.qty > 0 && i.qty <= i.low_at, isOut = (i: Item) => i.qty <= 0;
  const stock = show === "low" || show === "out" ? show : undefined, kinds = [...new Set(all.map((i) => i.category).filter(Boolean))].sort(), kind = kinds.find((k) => k === category) ?? "";
  const items = all.filter((i) => (!stock || (stock === "low" ? isLow(i) : isOut(i))) && (!kind || i.category === kind) && `${i.name} ${i.category}`.toLowerCase().includes(search.toLowerCase()));
  const tabs = [["In use", "", all.length], ["Running low", "low", all.filter(isLow).length], ["Sold out", "out", all.filter(isOut).length]] as const;
  const pieces = items.reduce((a, i) => a + i.qty, 0), value = items.reduce((a, i) => a + i.value, 0), worth = items.reduce((a, i) => a + i.qty * i.price, 0);
  const each = (i: Item) => i.unit_cost + i.unit_shipping + i.unit_tax;
  return (
    <Shell page="Inventory" title={t("Inventory")} button={<div className={css.row}><a className={css.soft} href="/admin/export/inventory" download>{t("Download for Excel")}</a><Link className="btn" href="/admin/inventory/new">{t("Add an item")}</Link></div>}>
      <nav className={css.tabs} aria-label={t("Filter items")}>
        {tabs.map(([name, value, n]) => <Link key={name} href={`/admin/inventory${value && `?show=${value}`}`} aria-current={!archived && (stock ?? "") === value ? "page" : undefined}>{t(name)}{!archived && ` ${n}`}</Link>)}
        <Link href="/admin/inventory?show=archived" aria-current={archived ? "page" : undefined}>{t("Archived")}</Link>
      </nav>
      <form className={css.search}>
        {(archived || stock) && <input type="hidden" name="show" value={stock ?? "archived"} />}
        <input type="search" name="q" key={search} defaultValue={search} placeholder={t("Item or category")} aria-label={t("Search items")} />
        {kinds.length > 1 && <select name="category" key={kind} defaultValue={kind} aria-label={t("Category")}><option value="">{t("All categories")}</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select>}
        <button className={css.soft}>{t("Search")}</button>
      </form>
      {!items.length ? <p className={css.none}>{t(search || kind ? "No items match that search." : stock === "low" ? "Nothing is running low." : stock === "out" ? "Nothing is sold out." : archived ? "Nothing is archived." : "No items yet. Add the first one with its photo, sizes and what you paid.")}</p> : (
        <>
          <p className={css.summary}>{rich("{n} pieces in stock. They cost you {cost} and sell for {worth}.", { n: <b>{pieces}</b>, cost: <b>{br(value)}</b>, worth: <b>{br(worth)}</b> })}</p>
          <div className={css.scroll}>
            <table>
              <thead><tr><th>{t("Item")}</th>{!archived && <th className={css.text}>{t("Customers see it")}</th>}<th>{t("In stock")}</th><th>{t("Cost each")}</th><th>{t("Selling price")}</th><th>{t("Profit each")}</th><th>{t("Sold")}</th></tr></thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id}>
                    <th scope="row"><Link href={`/admin/inventory/${i.id}`}>{i.photo ? <img src={`/admin/photo/${i.photo}`} alt="" loading="lazy" /> : <i />}<span>{i.name}<small>{i.category}</small></span></Link></th>
                    {!archived && <td className={css.text}><ShopSwitch id={i.id} name={i.name} on={i.visible} /></td>}
                    <td><b data-low={isOut(i) || undefined}>{isOut(i) ? t("Sold out") : i.qty}</b>{isLow(i) && <span className={css.badge} data-status="low">{t("Low")}</span>}<small>{i.sizes.filter((s) => s.qty).map((s) => `${s.size}: ${s.qty}`).join(", ")}</small></td>
                    <td>{each(i) ? br(each(i)) : t("Not known")}{each(i) > 0 && <small>{t("with shipping and tax")}</small>}</td><td>{money(i.price)}</td><td><span data-low={i.price < each(i) || undefined}>{each(i) ? br(i.price - each(i)) : t("Not known")}</span>{i.price > 0 && each(i) > 0 && <small>{t("{n}% of the price", { n: Math.round((1 - each(i) / i.price) * 100) })}</small>}</td><td>{i.sold}<small>{br(i.sold_for)}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!archived && (
        <section className={`${css.card} ${css.samples}`}>
          <h2>{t("Sample products")}</h2>
          <p>{t("The 12 drawn products that came with the website, with the outfit and lip shades sections. Hide them once your own items are in the shop.")}</p>
          <ShopSwitch name={t("sample products")} on={samples} />
        </section>
      )}
    </Shell>
  );
}
