import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { today } from "@/lib/dates";
import { stockChoices } from "@/lib/inventory";
import { newOrder } from "../../actions";
import { ActionForm, OrderItems } from "../../client";
import { Shell } from "../../shell";
import css from "../../admin.module.css";

export const metadata: Metadata = { title: "New order" };

export default async function NewOrder() {
  await requireAdmin();
  const stock = await stockChoices();
  return (
    <Shell page="Orders" title="New order">
      <ActionForm action={newOrder} className={css.form}>
        <input type="hidden" name="key" value={randomUUID()} />
        <fieldset className={css.wide}>
          <legend>Customer</legend>
          <div className={css.fields}>
            <label>Name<input name="name" required minLength={2} maxLength={80} autoComplete="off" /></label>
            <label>Phone number<input name="phone" type="tel" required maxLength={30} autoComplete="off" /></label>
            <label>Address (optional)<input name="address" maxLength={300} autoComplete="off" /></label>
            <label>Order date<input name="day" type="date" required defaultValue={today()} max={today()} /></label>
          </div>
        </fieldset>
        <OrderItems stock={stock} />
        <fieldset className={css.wide}>
          <legend>What I paid for this order (Br)</legend>
          <p className="note">Only for things ordered from Shein. Leave these empty until you know them. Items from your inventory bring their own costs.</p>
          <div className={css.fields}>
            <label>Paid to Shein<input name="item_cost" type="number" min={0} step="0.01" inputMode="decimal" /></label>
            <label>Shipping<input name="shipping_cost" type="number" min={0} step="0.01" inputMode="decimal" /></label>
            <label>Tax and customs<input name="tax_cost" type="number" min={0} step="0.01" inputMode="decimal" /></label>
          </div>
        </fieldset>
        <label className={css.wide}>Note (optional)<textarea name="note" rows={2} maxLength={1000} /></label>
        <button className="btn">Save order</button>
      </ActionForm>
    </Shell>
  );
}
