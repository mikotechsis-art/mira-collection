import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { newItem } from "../../actions";
import { ActionForm } from "../../client";
import { Shell } from "../../shell";
import { DetailFields, StockFields } from "../fields";
import css from "../../admin.module.css";

export const metadata: Metadata = { title: "Add an item" };

export default async function NewItem() {
  await requireAdmin();
  return (
    <Shell page="Inventory" title="Add an item">
      <ActionForm action={newItem} className={css.form}>
        <DetailFields />
        <StockFields sizes={["S", "M", "L", "XL"]} />
        <label className={`${css.wide} ${css.check}`}><input type="checkbox" name="visible" value="yes" />Show it in the shop now</label>
        <button className="btn">Save item</button>
      </ActionForm>
    </Shell>
  );
}
