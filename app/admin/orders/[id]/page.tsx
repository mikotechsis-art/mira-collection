import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { dayOf, today } from "@/lib/dates";
import { stockChoices } from "@/lib/inventory";
import { getOrder, listPayments, ordersBy, photoOf, sums } from "@/lib/orders";
import { money } from "@/lib/products";
import { PAY_METHODS } from "@/lib/status";
import { pay, removePayment, setCosts, setCustomer, setGoods, takeFromStock } from "../../actions";
import { ActionForm, OrderItems } from "../../client";
import { Amounts, br, Pic, Shell, StatusButtons, when } from "../../shell";
import css from "../../admin.module.css";

export const metadata: Metadata = { title: "Order" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const o = /^\d{1,9}$/.test(id) ? await getOrder(Number(id)) : undefined;
  if (!o) notFound();
  const [payments, stock, mine, theirs] = await Promise.all([listPayments(o.id), stockChoices(), stockChoices(o.id), ordersBy(o.phone)]);
  const s = sums(o), cancelled = o.status === "cancelled", bought = o.lines.some((l) => !l.sizeId) || o.item_cost !== null || o.shipping_cost !== null || o.tax_cost !== null;
  const open = !cancelled && o.status !== "delivered", margin = o.total > 0;

  return (
    <Shell page="Orders" title={`Order ${o.id}`} button={<Link className={css.soft} href={`/admin/orders/${o.id}/receipt`}>Receipt</Link>}>
      <section className={css.card}>
        <p>{o.name}, <a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`}>{o.phone}</a>. Ordered {when(o.created_at)}{o.source === "website" && " on the website"}{o.delivered_at && `, delivered ${when(o.delivered_at)}`}.{theirs > 1 && <> <Link href={`/admin?q=${encodeURIComponent(o.phone)}`}>See all {theirs} orders from this customer</Link></>}</p>
        {o.note && <p className={css.warn}>{o.note}</p>}
        <StatusButtons id={o.id} status={o.status} />
      </section>

      <div className={css.two}>
        <section className={css.card}>
          <h2>Items</h2>
          <ul className={css.lines}>
            {o.lines.map((l, i) => (
              <li key={i}>
                <span className={css.withpic}><Pic id={photoOf(o, l)} name={l.name} /><span>{l.n} x {l.name}{[l.color, l.size].filter(Boolean).map((x) => `, ${x}`).join("")}</span></span><b>{money(l.n * l.price)}</b>
                <small>{l.sizeId ? "From my inventory" : l.link ? <a href={l.link} target="_blank" rel="noreferrer">Open on Shein</a> : "Ordered for this customer"}</small>
                {!l.sizeId && !cancelled && stock.some((x) => x.qty >= l.n) && (
                  <details><summary>I have this in stock</summary>
                    <ActionForm action={takeFromStock} className={css.inline}>
                      <input type="hidden" name="id" value={o.id} /><input type="hidden" name="line" value={i} />
                      <select name="sizeId" aria-label={`Stock for ${l.name}`} defaultValue=""><option value="" disabled>Choose the item</option>{stock.filter((x) => x.qty >= l.n).map((x) => <option key={x.sizeId} value={x.sizeId}>{x.name}, {x.size} ({x.qty} left)</option>)}</select>
                      <button className={css.soft}>Take it from stock</button>
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
          <Amounts rows={[...(o.discount ? [["Discount", money(-o.discount)] as [string, string]] : []), ...(o.delivery_fee ? [["Delivery fee", money(o.delivery_fee)] as [string, string]] : []), ["Sold for", money(o.total), "total"]]} />
          {open ? (
            <details className={css.more}><summary>Change items, prices or delivery</summary>
              <ActionForm action={setGoods} className={css.form}>
                <input type="hidden" name="id" value={o.id} />
                <OrderItems key={JSON.stringify([o.lines, o.discount, o.delivery_fee])} stock={mine} saved={o} />
                <button className="btn">Save items</button>
              </ActionForm>
            </details>
          ) : <p className="note">To change the items, first set the status back to Arrived.</p>}
        </section>

        <section className={css.card}>
          <h2>Profit</h2>
          {cancelled
            ? <p>This order is cancelled, so it is not counted as a sale. Pieces from your inventory went back into stock. If something you bought for it has arrived, add it to your inventory with what you paid.</p>
            : <Amounts rows={[["Sold for", money(o.total)], ["Items", br(-s.item)], ["Shipping", br(-s.shipping)], ["Tax and customs", br(-s.tax)], ["Profit", s.missing ? "Fill in costs" : br(s.profit), "total"]]} />}
          {!cancelled && !s.missing && margin && <p className="note">You keep {Math.round((s.profit / o.total) * 100)} Br of every 100 Br.</p>}
        </section>

        <section className={css.card}>
          <h2>Customer payments</h2>
          <ul className={css.lines}>
            {payments.map((p) => (
              <li key={p.id}><span>{p.amount < 0 ? "Given back" : "Paid"} {when(p.at)}, {p.method}</span><b>{br(p.amount)}</b>
                <ActionForm action={removePayment} ask="Remove this payment? Do this only if it was entered by mistake."><input type="hidden" name="id" value={o.id} /><input type="hidden" name="payment" value={p.id} /><button className={css.text}>Remove</button></ActionForm>
              </li>
            ))}
          </ul>
          <Amounts rows={[["Paid so far", br(o.paid)], cancelled ? ["To give back", br(o.paid), "total"] : ["Left to pay", br(o.total - o.paid), o.total > o.paid ? "bad" : "total"]]} />
          <ActionForm action={pay} className={css.form} fresh>
            <input type="hidden" name="id" value={o.id} />
            <label>Amount (Br)<input name="amount" type="number" min={0} step="0.01" inputMode="decimal" required /></label>
            <label>Type<select name="type" defaultValue={cancelled ? "refund" : "paid"}><option value="paid">Customer paid</option><option value="refund">I gave money back</option></select></label>
            <label>With<select name="method">{PAY_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>Date<input name="day" type="date" required defaultValue={today()} max={today()} /></label>
            <button className="btn">Add payment</button>
          </ActionForm>
        </section>

        {bought && (
          <section className={css.card}>
            <h2>What I paid for this order</h2>
            <p className="note">For the items ordered from Shein. Write 0 if something was free.</p>
            <ActionForm action={setCosts} className={css.form}>
              <input type="hidden" name="id" value={o.id} />
              <label>Paid to Shein (Br)<input name="item_cost" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={o.item_cost ?? ""} /></label>
              <label>Shipping (Br)<input name="shipping_cost" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={o.shipping_cost ?? ""} /></label>
              <label>Tax and customs (Br)<input name="tax_cost" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={o.tax_cost ?? ""} /></label>
              <button className="btn">Save costs</button>
            </ActionForm>
          </section>
        )}

        <section className={css.card}>
          <h2>Customer details</h2>
          <ActionForm action={setCustomer} className={css.form}>
            <input type="hidden" name="id" value={o.id} />
            <label>Name<input name="name" required minLength={2} maxLength={80} defaultValue={o.name} /></label>
            <label>Phone number<input name="phone" type="tel" required maxLength={30} defaultValue={o.phone} /></label>
            <label>Address<input name="address" maxLength={300} defaultValue={o.address} /></label>
            {o.delivered_at && <label>Delivered on<input key={String(o.delivered_at)} name="delivered" type="date" required max={today()} defaultValue={dayOf(new Date(o.delivered_at))} /></label>}
            <label className={css.wide}>Note<textarea name="note" rows={2} maxLength={1000} defaultValue={o.note} /></label>
            <button className="btn">Save details</button>
          </ActionForm>
        </section>
      </div>
    </Shell>
  );
}
