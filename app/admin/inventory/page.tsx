import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listItems } from "@/lib/inventory";
import { money } from "@/lib/products";
import { samplesShown } from "@/lib/shop";
import { br, Shell, ShopSwitch } from "../shell";
import css from "../admin.module.css";

export const metadata: Metadata = { title: "Inventory" };

export default async function Inventory({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const { q, show } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 80) : "", archived = show === "archived";
  const [items, samples] = await Promise.all([listItems(search, archived), samplesShown()]);
  const pieces = items.reduce((a, i) => a + i.qty, 0), value = items.reduce((a, i) => a + i.value, 0), worth = items.reduce((a, i) => a + i.qty * i.price, 0);
  return (
    <Shell page="Inventory" title="Inventory" button={<Link className="btn" href="/admin/inventory/new">Add an item</Link>}>
      <nav className={css.tabs} aria-label="Filter items">
        <Link href="/admin/inventory" aria-current={!archived ? "page" : undefined}>In use</Link>
        <Link href="/admin/inventory?show=archived" aria-current={archived ? "page" : undefined}>Archived</Link>
      </nav>
      <form className={css.search}>
        {archived && <input type="hidden" name="show" value="archived" />}
        <input type="search" name="q" key={search} defaultValue={search} placeholder="Item or category" aria-label="Search items" />
        <button className={css.soft}>Search</button>
      </form>
      {!items.length ? <p className={css.none}>{search ? "No items match that search." : archived ? "Nothing is archived." : "No items yet. Add the first one with its photo, sizes and what you paid."}</p> : (
        <>
          <p className={css.summary}><b>{pieces}</b> pieces in stock. They cost you <b>{br(value)}</b> and sell for <b>{br(worth)}</b>.</p>
          <div className={css.scroll}>
            <table>
              <thead><tr><th>Item</th>{!archived && <th className={css.text}>Customers see it</th>}<th>In stock</th><th>Cost each</th><th>Shipping each</th><th>Tax each</th><th>Selling price</th><th>Sold</th><th>Sold for</th></tr></thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id}>
                    <th scope="row"><Link href={`/admin/inventory/${i.id}`}>{i.photo ? <img src={`/admin/photo/${i.photo}`} alt="" loading="lazy" /> : <i />}<span>{i.name}<small>{i.category}</small></span></Link></th>
                    {!archived && <td className={css.text}><ShopSwitch id={i.id} name={i.name} on={i.visible} /></td>}
                    <td><b data-low={i.qty === 0 || undefined}>{i.qty === 0 ? "Sold out" : i.qty}</b><small>{i.sizes.filter((s) => s.qty).map((s) => `${s.size}: ${s.qty}`).join(", ")}</small></td>
                    <td>{br(i.unit_cost)}</td><td>{br(i.unit_shipping)}</td><td>{br(i.unit_tax)}</td><td>{money(i.price)}</td><td>{i.sold}</td><td>{br(i.sold_for)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!archived && (
        <section className={`${css.card} ${css.samples}`}>
          <h2>Sample products</h2>
          <p>The 12 drawn products that came with the website, with the outfit and lip shades sections. Hide them once your own items are in the shop.</p>
          <ShopSwitch name="sample products" on={samples} />
        </section>
      )}
    </Shell>
  );
}
