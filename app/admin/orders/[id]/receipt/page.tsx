import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getOrder } from "@/lib/orders";
import { money, SHOP } from "@/lib/products";
import { LABEL } from "@/lib/status";
import { CopyButton, PrintButton } from "../../../client";
import { Amounts, br, Shell, when } from "../../../shell";
import css from "../../../admin.module.css";

export const metadata: Metadata = { title: "Receipt" };

/** For the customer, so it never shows costs, profit or private notes. */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const o = /^\d{1,9}$/.test(id) ? await getOrder(Number(id)) : undefined;
  if (!o) notFound();
  const lines = o.lines.map((l) => ({ what: `${l.n} x ${[l.name, l.color, l.size].filter(Boolean).join(", ")}`, each: l.n > 1 ? `${money(l.price)} each` : "", sum: money(l.n * l.price) }));
  const cancelled = o.status === "cancelled";
  const sums: [string, string, "total"?][] = [
    ...(o.discount ? [["Discount", money(-o.discount)] as [string, string]] : []), ...(o.delivery_fee ? [["Delivery", money(o.delivery_fee)] as [string, string]] : []),
    ["Total", money(o.total), "total"], ["Paid", br(o.paid)], ...(cancelled ? [] : [["Left to pay", br(o.total - o.paid), "total"] as [string, string, "total"]]),
  ];
  const message = [SHOP.name, `Order ${o.id}, ${when(o.created_at)}`, `Status: ${LABEL[o.status]}`, "", ...lines.map((l) => `${l.what}: ${l.sum}`), "", ...sums.map(([k, v]) => `${k}: ${v}`), ...(SHOP.phone ? ["", `Call us: ${SHOP.phone}`] : [])].join("\n");

  return (
    <Shell page="Orders" title={`Receipt for order ${o.id}`} button={<Link className={css.soft} href={`/admin/orders/${o.id}`}>Back to the order</Link>}>
      <div className={`${css.row} ${css.noprint}`}><PrintButton /><CopyButton text={message} /></div>
      <article className={css.receipt}>
        <header className={css.receipthead}><b>{SHOP.name}</b>{SHOP.phone && <span>{SHOP.phone}</span>}</header>
        <Amounts rows={[["Order", `${o.id}`], ["Date", when(o.created_at)], ["Status", LABEL[o.status]]]} />
        <p><b>{o.name}</b><br />{o.phone}{o.address && <><br />{o.address}</>}</p>
        <ul className={css.lines}>{lines.map((l, i) => <li key={i}><span>{l.what}</span><b>{l.sum}</b>{l.each && <small>{l.each}</small>}</li>)}</ul>
        <Amounts rows={sums as [string, string, "total"][]} />
        <p className="note">Thank you for shopping with {SHOP.name}.</p>
      </article>
    </Shell>
  );
}
