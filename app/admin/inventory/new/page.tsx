import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getWords } from "@/lib/lang";
import { newItem } from "../../actions";
import { ActionForm } from "../../client";
import { Shell } from "../../shell";
import { DetailFields, StockFields } from "../fields";
import css from "../../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Add an item") });

export default async function NewItem() {
  await requireAdmin();
  const { t } = await getWords();
  return (
    <Shell page="Inventory" title={t("Add an item")}>
      <ActionForm action={newItem} className={css.form}>
        <DetailFields />
        <StockFields sizes={["S", "M", "L", "XL"]} />
        <label className={`${css.wide} ${css.check}`}><input type="checkbox" name="visible" value="yes" />{t("Show it in the shop now")}</label>
        <button className="btn">{t("Save item")}</button>
      </ActionForm>
    </Shell>
  );
}
