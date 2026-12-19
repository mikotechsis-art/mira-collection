import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getChannel, postedAt } from "@/lib/channel";
import { getWords } from "@/lib/lang";
import { getItem, listMoves, type Move } from "@/lib/inventory";
import { addStock, postToChannel, removeMove, setArchived, setCount, setItem } from "../../actions";
import { ActionForm } from "../../client";
import { Amounts, Shell, ShopSwitch } from "../../shell";
import { DetailFields, StockFields } from "../fields";
import css from "../../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Item") });

const KIND = { receive: "Came in", sale: "Order", return: "Back from order", adjust: "Corrected" } as const satisfies Record<Move["kind"], string>;

export default async function ItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ notposted?: string }> }) {
  await requireAdmin();
  const { t, br, when } = await getWords();
  const { id } = await params;
  const item = /^\d{1,9}$/.test(id) ? await getItem(Number(id)) : undefined;
  if (!item) notFound();
  const [moves, channel, posted, { notposted }] = await Promise.all([listMoves(item.id), getChannel(), postedAt(item.id), searchParams]);
  const each = item.unit_cost + item.unit_shipping + item.unit_tax, inStock = item.sizes.filter((s) => s.qty > 0);

  return (
    <Shell page="Inventory" title={item.name} button={!item.archived && <ShopSwitch id={item.id} name={item.name} on={item.visible} />}>
      {notposted && !posted && <p className={css.warn}>{t("The item is saved, but it was not posted to your channel. Check that the bot is still an admin there, then post it below.")}</p>}
      <div className={css.two}>
        <section className={css.card}>
          <h2>{t("In stock")}</h2>
          <Amounts rows={[...item.sizes.map((s): [string, string] => [s.size, `${s.qty}`]), [t("All sizes"), t(item.qty === 1 ? "{n} piece" : "{n} pieces", { n: item.qty }), "total"]]} />
        </section>
        <section className={css.card}>
          <h2>{t("One piece")}</h2>
          <Amounts rows={[[t("Cost"), br(item.unit_cost)], [t("Shipping"), br(item.unit_shipping)], [t("Tax"), br(item.unit_tax)], [t("Selling price"), br(item.price)], [t("Profit"), br(item.price - each), "total"], [t("Sold so far"), t("{n} for {money}", { n: item.sold, money: br(item.sold_for) })]]} />
        </section>
        <section className={css.card}>
          <h2>{t("Add stock")}</h2>
          <ActionForm action={addStock} className={css.form} fresh>
            <input type="hidden" name="id" value={item.id} />
            <StockFields sizes={item.sizes.length ? item.sizes.map((s) => s.size) : ["S", "M", "L", "XL"]} />
            <button className="btn">{t("Add stock")}</button>
          </ActionForm>
        </section>
        <section className={css.card}>
          <h2>{t("Item details")}</h2>
          <ActionForm action={setItem} className={css.form}>
            <input type="hidden" name="id" value={item.id} />
            <DetailFields item={item} />
            <button className="btn">{t("Save details")}</button>
          </ActionForm>
        </section>
        {channel && !item.archived && (
          <section className={css.card}>
            <h2>{t("Telegram channel")}</h2>
            <p>{posted ? t("Posted to your channel on {date}.", { date: when(posted) }) : t("Not posted to your channel yet.")}</p>
            <p className="note">{t("The post has the photo, name, price and sizes in stock. Your costs are never in it.")} {!item.visible && t("Show the item in the shop first if you want an order button on the post.")}</p>
            <ActionForm action={postToChannel} ask={t(posted ? "Post {name} to your channel again?" : "Post {name} to your channel?", { name: item.name })}><input type="hidden" name="id" value={item.id} /><button className={css.soft}>{posted ? t("Post again") : t("Post to my channel")}</button></ActionForm>
          </section>
        )}
        {inStock.length > 0 && (
          <section className={css.card}>
            <h2>{t("Correct the count")}</h2>
            <p className="note">{t("For lost, damaged or miscounted pieces. Missing pieces are counted as a loss in your reports.")}</p>
            <ActionForm action={setCount} className={css.form} fresh>
              <label>{t("Size")}<select name="sizeId">{inStock.map((s) => <option key={s.id} value={s.id}>{t("{size} ({n} now)", { size: s.size, n: s.qty })}</option>)}</select></label>
              <label>{t("Pieces I counted")}<input name="count" type="number" min={0} step={1} inputMode="numeric" required /></label>
              <label className={css.wide}>{t("Reason")}<input name="note" required minLength={2} maxLength={200} placeholder={t("Damaged")} /></label>
              <button className="btn">{t("Correct")}</button>
            </ActionForm>
          </section>
        )}
        {item.qty === 0 && (
          <section className={css.card}>
            <h2>{item.archived ? t("This item is archived") : t("Not selling this any more?")}</h2>
            <p className="note">{t("Archiving takes it off the shop and the inventory list. Its past sales stay in your reports.")}</p>
            <ActionForm action={setArchived}><input type="hidden" name="id" value={item.id} /><button className={css.soft} name="archived" value={item.archived ? "no" : "yes"}>{item.archived ? t("Bring it back") : t("Archive item")}</button></ActionForm>
          </section>
        )}
      </div>
      <h2 className={css.heading}>{t("Stock history")}</h2>
      {!moves.length ? <p className={css.none}>{t("No stock has come in yet.")}</p> : (
        <div className={css.scroll}>
          <table>
            <thead><tr><th>{t("Date")}</th><th className={css.text}>{t("What happened")}</th><th>{t("Size")}</th><th>{t("Pieces")}</th><th>{t("Cost each")}</th><th>{t("Shipping each")}</th><th>{t("Tax each")}</th><th /></tr></thead>
            <tbody>
              {moves.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{when(m.at)}</th>
                  <td className={css.text}>{m.order_id ? <Link href={`/admin/orders/${m.order_id}`}>{t(KIND[m.kind])} {m.order_id}</Link> : t(KIND[m.kind])}<small>{m.note}</small></td>
                  <td>{m.size}</td><td>{m.qty > 0 ? `+${m.qty}` : m.qty}</td><td>{br(m.unit_cost)}</td><td>{br(m.unit_shipping)}</td><td>{br(m.unit_tax)}</td>
                  <td>{m.latest && (m.kind === "receive" || m.kind === "adjust") && <ActionForm action={removeMove} ask={t("Remove this entry? Do this only if it was entered by mistake.")}><input type="hidden" name="id" value={m.id} /><button className={css.text}>{t("Remove")}</button></ActionForm>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}
