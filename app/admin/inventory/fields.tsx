import { today } from "@/lib/dates";
import { PhotoInput, SizeRows } from "../client";
import css from "../admin.module.css";

type Details = { name: string; category: string; link: string; price: number; photo: number | null; low_at: number };
export function DetailFields({ item }: { item?: Details }) {
  return (
    <>
      <PhotoInput key={item?.photo} current={item?.photo} />
      <label>Item name<input name="name" required minLength={2} maxLength={120} defaultValue={item?.name} /></label>
      <label>Category (optional)<input name="category" maxLength={60} placeholder="Dresses, shoes, bags" defaultValue={item?.category} /></label>
      <label>Selling price (Br)<input name="price" type="number" min={0} step={1} inputMode="numeric" required defaultValue={item?.price} /></label>
      <label>Shein link (optional)<input name="link" type="url" maxLength={1000} placeholder="https://" defaultValue={item?.link} /></label>
      <label>Warn me when this many are left<input name="low_at" type="number" min={0} step={1} inputMode="numeric" defaultValue={item?.low_at ?? 2} /></label>
    </>
  );
}

export function StockFields({ sizes }: { sizes: string[] }) {
  return (
    <>
      <label>Cost of one piece (Br)<input name="unit_cost" type="number" min={0} step="0.01" inputMode="decimal" required /></label>
      <label>Shipping for one piece (Br)<input name="unit_shipping" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" /></label>
      <label>Tax for one piece (Br)<input name="unit_tax" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" /></label>
      <label>Date it came in<input name="day" type="date" required defaultValue={today()} max={today()} /></label>
      <SizeRows sizes={sizes} />
      <p className={`note ${css.wide}`}>Paid one shipping or tax bill for many pieces? Divide it by the number of pieces.</p>
    </>
  );
}
