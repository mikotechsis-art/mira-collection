import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { showDay, today } from "@/lib/dates";
import { getExpense, listExpenses } from "@/lib/reports";
import { EXPENSE_KINDS, type ExpenseKind } from "@/lib/status";
import { newExpense, removeExpense, setExpense } from "../actions";
import { ActionForm } from "../client";
import { DateRange, readRange, type Search } from "../range";
import { br, Shell } from "../shell";
import css from "../admin.module.css";

export const metadata: Metadata = { title: "Expenses" };

export default async function Expenses({ searchParams }: { searchParams: Search }) {
  await requireAdmin();
  const asked = await searchParams, { from, to } = readRange(asked), here = `/admin/expenses?from=${from}&to=${to}`;
  const [expenses, edit] = await Promise.all([listExpenses(from, to), typeof asked.edit === "string" && /^\d{1,9}$/.test(asked.edit) ? getExpense(Number(asked.edit)) : undefined]);
  const total = expenses.reduce((a, e) => a + e.amount, 0);
  const byKind = (Object.keys(EXPENSE_KINDS) as ExpenseKind[]).map((k) => ({ k, sum: expenses.reduce((a, e) => a + (e.kind === k ? e.amount : 0), 0) })).filter((x) => x.sum).sort((a, b) => b.sum - a.sum);
  return (
    <Shell page="Expenses" title="Expenses" button={<a className={css.soft} href={`/admin/export/expenses?from=${from}&to=${to}`} download>Download for Excel</a>}>
      <section className={css.card}>
        <h2>{edit ? "Change this expense" : "Add an expense"}</h2>
        {!edit && <p className="note">Only for costs that are not already on an order or an item, such as business tax, packaging or local delivery.</p>}
        <ActionForm key={edit?.id} action={edit ? setExpense : newExpense} className={css.form} fresh={!edit}>
          {edit && <input type="hidden" name="id" value={edit.id} />}
          <label>Type<select name="kind" defaultValue={edit?.kind}>{Object.entries(EXPENSE_KINDS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
          <label>Amount (Br)<input name="amount" type="number" min={0} step="0.01" inputMode="decimal" required defaultValue={edit?.amount} /></label>
          <label>Date<input name="day" type="date" required defaultValue={edit?.day ?? today()} max={today()} /></label>
          <label>What it was for<input name="note" required minLength={2} maxLength={200} defaultValue={edit?.note} /></label>
          <button className="btn">{edit ? "Save changes" : "Add expense"}</button>
        </ActionForm>
        {edit && <Link href={here}>Back to adding expenses</Link>}
      </section>

      <DateRange path="/admin/expenses" from={from} to={to} />
      <h2 className={css.heading}>{from === to ? showDay(from) : `${showDay(from)} to ${showDay(to)}`}</h2>
      {!expenses.length ? <p className={css.none}>No expenses in these dates.</p> : (
        <>
          <section className={css.card}>
            <p>Total spent <b className={css.figure}>{br(total)}</b></p>
            <ul className={css.shares}>{byKind.map(({ k, sum }) => <li key={k}><span>{EXPENSE_KINDS[k]}</span><i><i style={{ width: `${(sum / byKind[0].sum) * 100}%` }} /></i><b>{br(sum)}</b></li>)}</ul>
          </section>
          <div className={css.scroll}>
            <table>
              <thead><tr><th>Date</th><th className={css.text}>What it was for</th><th className={css.text}>Type</th><th>Amount</th><th /></tr></thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}><th scope="row">{showDay(e.day)}</th><td className={css.text}>{e.note}</td><td className={css.text}>{EXPENSE_KINDS[e.kind]}</td><td>{br(e.amount)}</td>
                    <td><div className={css.acts}><Link href={`${here}&edit=${e.id}`}>Edit</Link><ActionForm action={removeExpense} ask="Remove this expense?"><input type="hidden" name="id" value={e.id} /><button className={css.text}>Remove</button></ActionForm></div></td></tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row">Total</th><td /><td /><td>{br(total)}</td><td /></tr></tfoot>
            </table>
          </div>
        </>
      )}
    </Shell>
  );
}
