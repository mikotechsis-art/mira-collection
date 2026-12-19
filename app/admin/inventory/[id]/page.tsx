import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getItem, listMoves, type Move } from "@/lib/inventory";
import { addStock, removeMove, setArchived, setCount, setItem } from "../../actions";
import { ActionForm } from "../../client";
import { Amounts, br, Shell, ShopSwitch, when } from "../../shell";
import { DetailFields, StockFields } from "../fields";
import css from "../../admin.module.css";

export const metadata: Metadata = { title: "Item" };

const KIND: Record<Move["kind"], string> = { receive: "Came in", sale: "Order", return: "Back from order", adjust: "Corrected" };

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const item = /^\d{1,9}$/.test(id) ? await getItem(Number(id)) : undefined;
  if (!item) notFound();
  const moves = await listMoves(item.id), each = item.unit_cost + item.unit_shipping + item.unit_tax, inStock = item.sizes.filter((s) => s.qty > 0);

  return (
    <Shell page="Inventory" title={item.name} button={!item.archived && <ShopSwitch id={item.id} name={item.name} on={item.visible} />}>
      <div className={css.two}>
        <section className={css.card}>
          <h2>In stock</h2>
          <Amounts rows={[...item.sizes.map((s): [string, string] => [s.size, `${s.qty}`]), ["All sizes", `${item.qty} pieces`, "total"]]} />
        </section>
        <section className={css.card}>
          <h2>One piece</h2>
          <Amounts rows={[["Cost", br(item.unit_cost)], ["Shipping", br(item.unit_shipping)], ["Tax", br(item.unit_tax)], ["Selling price", br(item.price)], ["Profit", br(item.price - each), "total"], ["Sold so far", `${item.sold} for ${br(item.sold_for)}`]]} />
        </section>
        <section className={css.card}>
          <h2>Add stock</h2>
          <ActionForm action={addStock} className={css.form} fresh>
            <input type="hidden" name="id" value={item.id} />
            <StockFields sizes={item.sizes.length ? item.sizes.map((s) => s.size) : ["S", "M", "L", "XL"]} />
            <button className="btn">Add stock</button>
          </ActionForm>
        </section>
        <section className={css.card}>
          <h2>Item details</h2>
          <ActionForm action={setItem} className={css.form}>
            <input type="hidden" name="id" value={item.id} />
            <DetailFields item={item} />
            <button className="btn">Save details</button>
          </ActionForm>
        </section>
        {inStock.length > 0 && (
          <section className={css.card}>
            <h2>Correct the count</h2>
            <p className="note">For lost, damaged or miscounted pieces. Missing pieces are counted as a loss in your reports.</p>
            <ActionForm action={setCount} className={css.form} fresh>
              <label>Size<select name="sizeId">{inStock.map((s) => <option key={s.id} value={s.id}>{s.size} ({s.qty} now)</option>)}</select></label>
              <label>Pieces I counted<input name="count" type="number" min={0} step={1} inputMode="numeric" required /></label>
              <label className={css.wide}>Reason<input name="note" required minLength={2} maxLength={200} placeholder="Damaged" /></label>
              <button className="btn">Correct</button>
            </ActionForm>
          </section>
        )}
        {item.qty === 0 && (
          <section className={css.card}>
            <h2>{item.archived ? "This item is archived" : "Not selling this any more?"}</h2>
            <p className="note">Archiving takes it off the shop and the inventory list. Its past sales stay in your reports.</p>
            <ActionForm action={setArchived}><input type="hidden" name="id" value={item.id} /><button className={css.soft} name="archived" value={item.archived ? "no" : "yes"}>{item.archived ? "Bring it back" : "Archive item"}</button></ActionForm>
          </section>
        )}
      </div>
      <h2 className={css.heading}>Stock history</h2>
      {!moves.length ? <p className={css.none}>No stock has come in yet.</p> : (
        <div className={css.scroll}>
          <table>
            <thead><tr><th>Date</th><th className={css.text}>What happened</th><th>Size</th><th>Pieces</th><th>Cost each</th><th>Shipping each</th><th>Tax each</th><th /></tr></thead>
            <tbody>
              {moves.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{when(m.at)}</th>
                  <td className={css.text}>{m.order_id ? <Link href={`/admin/orders/${m.order_id}`}>{KIND[m.kind]} {m.order_id}</Link> : KIND[m.kind]}<small>{m.note}</small></td>
                  <td>{m.size}</td><td>{m.qty > 0 ? `+${m.qty}` : m.qty}</td><td>{br(m.unit_cost)}</td><td>{br(m.unit_shipping)}</td><td>{br(m.unit_tax)}</td>
                  <td>{m.latest && (m.kind === "receive" || m.kind === "adjust") && <ActionForm action={removeMove} ask="Remove this entry? Do this only if it was entered by mistake."><input type="hidden" name="id" value={m.id} /><button className={css.text}>Remove</button></ActionForm>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}
