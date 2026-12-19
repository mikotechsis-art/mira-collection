import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { showDay, today } from "@/lib/dates";
import { listExpenses } from "@/lib/reports";
import { newExpense, removeExpense } from "../actions";
import { ActionForm } from "../client";
import { br, Shell } from "../shell";
import css from "../admin.module.css";

export const metadata: Metadata = { title: "Expenses" };
const KIND = { tax: "Tax", shipping: "Shipping", other: "Other" };

export default async function Expenses() {
  await requireAdmin();
  const expenses = await listExpenses();
  return (
    <Shell page="Expenses" title="Expenses">
      <section className={css.card}>
        <h2>Add an expense</h2>
        <p className="note">Only for costs that are not already on an order or an item, such as business tax, packaging or local delivery.</p>
        <ActionForm action={newExpense} className={css.form} fresh>
          <label>Type<select name="kind">{Object.entries(KIND).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
          <label>Amount (Br)<input name="amount" type="number" min={0} step="0.01" inputMode="decimal" required /></label>
          <label>Date<input name="day" type="date" required defaultValue={today()} max={today()} /></label>
          <label>What it was for<input name="note" required minLength={2} maxLength={200} /></label>
          <button className="btn">Add expense</button>
        </ActionForm>
      </section>
      {!expenses.length ? <p className={css.none}>No expenses yet.</p> : (
        <div className={css.scroll}>
          <table>
            <thead><tr><th>Date</th><th className={css.text}>What it was for</th><th className={css.text}>Type</th><th>Amount</th><th /></tr></thead>
            <tbody>
              {expenses.map((e) => (
                <tr key={e.id}><th scope="row">{showDay(e.day)}</th><td className={css.text}>{e.note}</td><td className={css.text}>{KIND[e.kind]}</td><td>{br(e.amount)}</td>
                  <td><ActionForm action={removeExpense} ask="Remove this expense?"><input type="hidden" name="id" value={e.id} /><button className={css.text}>Remove</button></ActionForm></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {expenses.length === 200 && <p className={css.none}>Showing the latest 200. Older ones are still counted in your reports.</p>}
    </Shell>
  );
}
