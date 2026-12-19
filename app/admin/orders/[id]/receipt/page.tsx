import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getWords } from "@/lib/lang";
import { getOrder } from "@/lib/orders";
import { SHOP } from "@/lib/products";
import { LABEL } from "@/lib/status";
import { CopyButton, PrintButton } from "../../../client";
import { Amounts, Shell } from "../../../shell";
import css from "../../../admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getWords()).t("Receipt") });

/** For the customer, so it never shows costs, profit or private notes. */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { t, say, br, money, dated } = await getWords();
  const { id } = await params;
  const o = /^\d{1,9}$/.test(id) ? await getOrder(Number(id)) : undefined;
  if (!o) notFound();
  const lines = o.lines.map((l) => ({ what: `${l.n} x ${[l.name, l.color && say(l.color), l.size].filter(Boolean).join(", ")}`, each: l.n > 1 ? t("{price} each", { price: money(l.price) }) : "", sum: money(l.n * l.price) }));
  const cancelled = o.status === "cancelled";
  const sums: [string, string, "total"?][] = [
    ...(o.discount ? [[t("Discount"), money(-o.discount)] as [string, string]] : []), ...(o.delivery_fee ? [[t("Delivery"), money(o.delivery_fee)] as [string, string]] : []),
    [t("Total"), money(o.total), "total"], [t("Paid"), br(o.paid)], ...(cancelled ? [] : [[t("Left to pay"), br(o.total - o.paid), "total"] as [string, string, "total"]]),
  ];
  const message = [SHOP.name, `${t("Order {n}", { n: o.id })}, ${dated(o.created_at)}`, t("Status: {status}", { status: t(LABEL[o.status]) }), "", ...lines.map((l) => `${l.what}: ${l.sum}`), "", ...sums.map(([k, v]) => `${k}: ${v}`), ...(SHOP.phone ? ["", t("Call us: {phone}", { phone: SHOP.phone })] : [])].join("\n");

  return (
    <Shell page="Orders" title={t("Receipt for order {n}", { n: o.id })} button={<Link className={css.soft} href={`/admin/orders/${o.id}`}>{t("Back to the order")}</Link>}>
      <div className={`${css.row} ${css.noprint}`}><PrintButton /><CopyButton text={message} /></div>
      <article className={css.receipt}>
        <header className={css.receipthead}><b>{SHOP.name}</b>{SHOP.phone && <span>{SHOP.phone}</span>}</header>
        <Amounts rows={[[t("Order"), `${o.id}`], [t("Date"), dated(o.created_at)], [t("Status"), t(LABEL[o.status])]]} />
        <p><b>{o.name}</b><br />{o.phone}{o.address && <><br />{o.address}</>}</p>
        <ul className={css.lines}>{lines.map((l, i) => <li key={i}><span>{l.what}</span><b>{l.sum}</b>{l.each && <small>{l.each}</small>}</li>)}</ul>
        <Amounts rows={sums as [string, string, "total"][]} />
        <p className="note">{t("Thank you for shopping with {shop}.", { shop: SHOP.name })}</p>
      </article>
    </Shell>
  );
}
