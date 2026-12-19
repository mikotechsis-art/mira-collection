import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getWords } from "@/lib/lang";
import { DateField } from "@/components/datefield";
import { dayOf, today } from "@/lib/dates";
import { stockChoices } from "@/lib/inventory";
import { getOrder, listPayments, ordersBy, photoOf, sums } from "@/lib/orders";
import { PAY_METHODS } from "@/lib/status";
import { pay, removePayment, setCosts, setCustomer, setGoods, takeFromStock } from "../../actions";
import { ActionForm, OrderItems } from "../../client";
import { Amounts, Pic, Shell, StatusButtons } from "../../shell";
import css from "../../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Order") });

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { t, say, br, money, when } = await getWords();
  const { id } = await params;
  const o = /^\d{1,9}$/.test(id) ? await getOrder(Number(id)) : undefined;
  if (!o) notFound();
  const [payments, stock, mine, theirs] = await Promise.all([listPayments(o.id), stockChoices(), stockChoices(o.id), ordersBy(o.phone)]);
  const s = sums(o), cancelled = o.status === "cancelled", bought = o.lines.some((l) => !l.sizeId) || o.item_cost !== null || o.shipping_cost !== null || o.tax_cost !== null;
  const open = !cancelled && o.status !== "delivered", margin = o.total > 0;

  return (
    <Shell page="Orders" title={t("Order {n}", { n: o.id })} button={<Link className={css.soft} href={`/admin/orders/${o.id}/receipt`}>{t("Receipt")}</Link>}>
      <section className={css.card}>
        <p>{o.name}, <a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`}>{o.phone}</a>. {t("Ordered {date}", { date: when(o.created_at) })}{o.source === "website" && ` ${t("on the website")}`}{o.delivered_at && `, ${t("delivered {date}", { date: when(o.delivered_at) })}`}.{theirs > 1 && <> <Link href={`/admin?q=${encodeURIComponent(o.phone)}`}>{t("See all {n} orders from this customer", { n: theirs })}</Link></>}</p>
        {o.note && <p className={css.warn}>{o.note}</p>}
        <StatusButtons id={o.id} status={o.status} />
      </section>

      <div className={css.two}>
        <section className={css.card}>
          <h2>{t("Items")}</h2>
          <ul className={css.lines}>
            {o.lines.map((l, i) => (
              <li key={i}>
                <span className={css.withpic}><Pic id={photoOf(o, l)} name={l.name} /><span>{l.n} x {l.name}{[l.color && say(l.color), l.size].filter(Boolean).map((x) => `, ${x}`).join("")}</span></span><b>{money(l.n * l.price)}</b>
                <small>{l.sizeId ? t("From my inventory") : l.link ? <a href={l.link} target="_blank" rel="noreferrer">{t("Open on Shein")}</a> : t("Ordered for this customer")}</small>
                {!l.sizeId && !cancelled && stock.some((x) => x.qty >= l.n) && (
                  <details><summary>{t("I have this in stock")}</summary>
                    <ActionForm action={takeFromStock} className={css.inline}>
                      <input type="hidden" name="id" value={o.id} /><input type="hidden" name="line" value={i} />
                      <select name="sizeId" aria-label={t("Stock for {name}", { name: l.name })} defaultValue=""><option value="" disabled>{t("Choose the item")}</option>{stock.filter((x) => x.qty >= l.n).map((x) => <option key={x.sizeId} value={x.sizeId}>{t("{item} ({n} left)", { item: `${x.name}, ${x.size}`, n: x.qty })}</option>)}</select>
                      <button className={css.soft}>{t("Take it from stock")}</button>
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
          <Amounts rows={[...(o.discount ? [[t("Discount"), money(-o.discount)] as [string, string]] : []), ...(o.delivery_fee ? [[t("Delivery fee"), money(o.delivery_fee)] as [string, string]] : []), [t("Sold for"), money(o.total), "total"]]} />
          {open ? (
            <details className={css.more}><summary>{t("Change items, prices or delivery")}</summary>
              <ActionForm action={setGoods} className={css.form}>
                <input type="hidden" name="id" value={o.id} />
                <OrderItems key={JSON.stringify([o.lines, o.discount, o.delivery_fee])} stock={mine} saved={o} />
                <button className="btn">{t("Save items")}</button>
              </ActionForm>
            </details>
          ) : <p className="note">{t("To change the items, first set the status back to Arrived.")}</p>}
        </section>

        <section className={css.card}>
          <h2>{t("Profit")}</h2>
          {cancelled
            ? <p>{t("This order is cancelled, so it is not counted as a sale. Pieces from your inventory went back into stock. If something you bought for it has arrived, add it to your inventory with what you paid.")}</p>
            : <Amounts rows={[[t("Sold for"), money(o.total)], [t("Items"), br(-s.item)], [t("Shipping"), br(-s.shipping)], [t("Tax and customs"), br(-s.tax)], [t("Profit"), s.missing ? t("Fill in costs") : br(s.profit), "total"]]} />}
          {!cancelled && !s.missing && margin && <p className="note">{t("You keep {n} Br of every 100 Br.", { n: Math.round((s.profit / o.total) * 100) })}</p>}
        </section>

        <section className={css.card}>
          <h2>{t("Customer payments")}</h2>
          <ul className={css.lines}>
            {payments.map((p) => (
              <li key={p.id}><span>{t(p.amount < 0 ? "Given back {date}" : "Paid {date}", { date: when(p.at) })}, {say(p.method)}</span><b>{br(p.amount)}</b>
                <ActionForm action={removePayment} ask={t("Remove this payment? Do this only if it was entered by mistake.")}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="payment" value={p.id} /><button className={css.text}>{t("Remove")}</button></ActionForm>
              </li>
            ))}
          </ul>
          <Amounts rows={[[t("Paid so far"), br(o.paid)], cancelled ? [t("To give back"), br(o.paid), "total"] : [t("Left to pay"), br(o.total - o.paid), o.total > o.paid ? "bad" : "total"]]} />
          <ActionForm action={pay} className={css.form} fresh>
            <input type="hidden" name="id" value={o.id} />
            <label>{t("Amount (Br)")}<input name="amount" type="number" min={0} step="0.01" inputMode="decimal" required /></label>
            <label>{t("Type")}<select name="type" defaultValue={cancelled ? "refund" : "paid"}><option value="paid">{t("Customer paid")}</option><option value="refund">{t("I gave money back")}</option></select></label>
            <label>{t("With")}<select name="method">{PAY_METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></label>
            <DateField label={t("Date")} name="day" defaultValue={today()} max={today()} />
            <button className="btn">{t("Add payment")}</button>
          </ActionForm>
        </section>

        {bought && (
          <section className={css.card}>
            <h2>{t("What I paid for this order")}</h2>
            <p className="note">{t("For the items ordered from Shein. Write 0 if something was free.")}</p>
            <ActionForm action={setCosts} className={css.form}>
              <input type="hidden" name="id" value={o.id} />
              <label>{t("Paid to Shein (Br)")}<input name="item_cost" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={o.item_cost ?? ""} /></label>
              <label>{t("Shipping (Br)")}<input name="shipping_cost" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={o.shipping_cost ?? ""} /></label>
              <label>{t("Tax and customs (Br)")}<input name="tax_cost" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={o.tax_cost ?? ""} /></label>
              <button className="btn">{t("Save costs")}</button>
            </ActionForm>
          </section>
        )}

        <section className={css.card}>
          <h2>{t("Customer details")}</h2>
          <ActionForm action={setCustomer} className={css.form}>
            <input type="hidden" name="id" value={o.id} />
            <label>{t("Name")}<input name="name" required minLength={2} maxLength={80} defaultValue={o.name} /></label>
            <label>{t("Phone number")}<input name="phone" type="tel" required maxLength={30} defaultValue={o.phone} /></label>
            <label>{t("Address")}<input name="address" maxLength={300} defaultValue={o.address} /></label>
            {o.delivered_at && <DateField key={String(o.delivered_at)} label={t("Delivered on")} name="delivered" max={today()} defaultValue={dayOf(new Date(o.delivered_at))} />}
            <label className={css.wide}>{t("Note")}<textarea name="note" rows={2} maxLength={1000} defaultValue={o.note} /></label>
            <button className="btn">{t("Save details")}</button>
          </ActionForm>
        </section>
      </div>
    </Shell>
  );
}
