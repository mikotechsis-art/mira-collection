import { DateField } from "@/components/datefield";
import { today } from "@/lib/dates";
import { getWords } from "@/lib/lang";
import { PhotoInput, SizeRows } from "../client";
import css from "../admin.module.css";

type Details = { name: string; category: string; link: string; price: number; photo: number | null; low_at: number };
export async function DetailFields({ item }: { item?: Details }) {
  const { t } = await getWords();
  return (
    <>
      <PhotoInput key={item?.photo} current={item?.photo} label={t("Photo")} />
      <label>{t("Item name")}<input name="name" required minLength={2} maxLength={120} defaultValue={item?.name} /></label>
      <label>{t("Category (optional)")}<input name="category" maxLength={60} placeholder={t("Dresses, shoes, bags")} defaultValue={item?.category} /></label>
      <label>{t("Selling price (Br)")}<input name="price" type="number" min={0} step={1} inputMode="numeric" required defaultValue={item?.price} /></label>
      <label>{t("Shein link (optional)")}<input name="link" type="url" maxLength={1000} placeholder="https://" defaultValue={item?.link} /></label>
      <label>{t("Warn me when this many are left")}<input name="low_at" type="number" min={0} step={1} inputMode="numeric" defaultValue={item?.low_at ?? 2} /></label>
    </>
  );
}

export async function StockFields({ sizes }: { sizes: string[] }) {
  const { t } = await getWords();
  return (
    <>
      <label>{t("Cost of one piece (Br)")}<input name="unit_cost" type="number" min={0} step="0.01" inputMode="decimal" required /></label>
      <label>{t("Shipping for one piece (Br)")}<input name="unit_shipping" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" /></label>
      <label>{t("Tax for one piece (Br)")}<input name="unit_tax" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" /></label>
      <DateField label={t("Date it came in")} name="day" defaultValue={today()} max={today()} />
      <SizeRows sizes={sizes} />
      <p className={`note ${css.wide}`}>{t("Paid one shipping or tax bill for many pieces? Divide it by the number of pieces.")}</p>
    </>
  );
}
