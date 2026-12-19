import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getChannel } from "@/lib/channel";
import { getWords } from "@/lib/lang";
import { telegramReady } from "@/lib/telegram-api";
import { newItem } from "../../actions";
import { ActionForm } from "../../client";
import { Shell } from "../../shell";
import { DetailFields, StockFields } from "../fields";
import css from "../../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Add an item") });

export default async function NewItem() {
  await requireAdmin();
  const { t } = await getWords(), channel = await getChannel();
  return (
    <Shell page="Inventory" title={t("Add an item")}>
      <ActionForm action={newItem} className={css.form}>
        <DetailFields />
        <StockFields sizes={["S", "M", "L", "XL"]} />
        <label className={`${css.wide} ${css.check}`}><input type="checkbox" name="visible" value="yes" />{t("Show it in the shop now")}</label>
        {!channel && telegramReady() && <p className={css.wide}><Link href="/admin/telegram">{t("Connect your Telegram channel to post new items there")}</Link></p>}
        {channel && <label className={`${css.wide} ${css.check}`}><input type="checkbox" name="channel" value="yes" defaultChecked />{t("Post it to my channel {name}", { name: channel.title })}</label>}
        <button className="btn">{t("Save item")}</button>
      </ActionForm>
    </Shell>
  );
}
