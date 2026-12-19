import "server-only";
import { z } from "zod";
import { query, transaction, UserError, type Query } from "./db";
import { atDay, link, optionalCost, pastDay, price, returnStock, savePhoto, takeStock, whole } from "./inventory";
import { byId, SHOP } from "./products";
import { itemIdOf, samplesShown } from "./shop";
import { PAY_METHODS, STATUSES, type Status } from "./status";
import type { Words } from "./datewords";

/** id and color come from the website. sizeId is set when the pieces come out of the inventory. */
export type OrderLine = { id?: string; name: string; color?: string; size?: string; n: number; price: number; sizeId?: number; link?: string; photo?: number };
export type Order = {
  id: number; created_at: Date; delivered_at: Date | null; source: "website" | "shop";
  name: string; phone: string; address: string; note: string;
  lines: OrderLine[]; discount: number; delivery_fee: number; total: number; status: Status; paid: number;
  item_cost: number | null; shipping_cost: number | null; tax_cost: number | null; // paid for this order
  stock_photos: Record<string, number> | null; // photos of the inventory items, by sizeId
  stock_cost: number; stock_shipping: number; stock_tax: number; // came with the pieces taken from stock
};

export const photoOf = (o: Order, l: OrderLine) => l.photo ?? (l.sizeId ? o.stock_photos?.[l.sizeId] : undefined);
const fromStock = (lines: OrderLine[]) => lines.flatMap((l) => (l.sizeId ? [{ sizeId: l.sizeId, n: l.n }] : []));

const phone = z.string().trim().max(30, "Enter a valid phone number.").refine((v) => /^[+\d\s()-]+$/.test(v) && v.replace(/\D/g, "").length >= 9, "Enter a valid phone number.");
const Input = z.object({
  key: z.uuid(),
  name: z.string().trim().min(2, "Enter your name.").max(80, "That name is too long."),
  phone,
  address: z.string().trim().min(4, "Enter your delivery address.").max(300, "That address is too long."),
  total: z.number().optional(), // what the customer saw
  lines: z.array(z.object({ id: z.string(), color: z.string(), size: z.string().optional(), n: z.number().int().min(1).max(20, "For more than 20 of one item, contact the shop.") })).min(1, "Your bag is empty.").max(40),
});

export type PlaceResult = { ok: true; number: number; total: number } | { ok: false; error: string };

/** say puts problems in the customer's language. onNew runs once for an order that was really added, not when the same one is sent twice. */
export async function createOrder(raw: unknown, say: Words["say"], onNew?: (id: number) => void): Promise<PlaceResult> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: say(parsed.error.issues[0].message) };
  try {
    let added = 0;
    const result = await transaction((q) => placeOrder(q, parsed.data, (id) => { added = id; }));
    if (added) onNew?.(added);
    return result;
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: say(e.text, e.vars) };
    throw e;
  }
}

async function placeOrder(q: Query, { key, name, phone, address, total: seenTotal, lines: wanted }: z.infer<typeof Input>, added: (id: number) => void): Promise<PlaceResult> {
  // The same request sent twice (double tap, slow network) gives one order.
  const sent = async () => (await q<{ id: number; total: number }>("select id, total from orders where request_key = $1", [key])).at(0);
  const before = await sent();
  if (before) return { ok: true, number: before.id, total: before.total };
  const [{ n }] = await q<{ n: number }>("select count(*)::int as n from orders where phone = $1 and source = 'website' and created_at > now() - interval '1 hour'", [phone]);
  if (n >= 10) throw new UserError("Too many orders from this number. Please contact the shop.");

  // Names and prices always come from the shop's own data, never from the browser.
  const samples = await samplesShown(q), lines: OrderLine[] = [];
  const gone = () => new UserError("Something in your bag is no longer available. Reload the page and try again.");
  for (const l of wanted) {
    const itemId = itemIdOf(l.id);
    if (itemId) {
      const s = (await q<{ id: number; name: string; price: number; size: string }>("select s.id, i.name, i.price, s.size from items i join item_sizes s on s.item_id = i.id where i.id = $1 and s.size = $2 and i.visible and not i.archived", [itemId, l.size ?? ""])).at(0);
      if (!s) throw gone();
      lines.push({ name: s.name, size: s.size, n: l.n, price: s.price, sizeId: s.id });
      continue;
    }
    const p = samples ? byId(l.id) : undefined;
    if (!p || !Object.hasOwn(p.colors, l.color) || (p.sizes ? !l.size || !p.sizes.includes(l.size) : l.size)) throw gone();
    lines.push({ id: p.id, name: p.name, color: l.color, size: l.size, n: l.n, price: p.price });
  }
  const total = lines.reduce((a, l) => a + l.price * l.n, 0);
  if (total > 2e9) throw new UserError("That order is too large. Please contact the shop.");
  if (seenTotal !== undefined && seenTotal !== total) throw new UserError("A price has changed, and the total is now {total}. Reload the page to see it.", { total: { br: total } });

  const row = (await q<{ id: number }>(
    "insert into orders (request_key, name, phone, address, lines, total) values ($1, $2, $3, $4, $5::jsonb, $6) on conflict (request_key) do nothing returning id",
    [key, name, phone, address, JSON.stringify(lines), total])).at(0);
  if (!row) return { ok: true, number: (await sent())!.id, total };
  await takeStock(q, row.id, fromStock(lines));
  added(row.id);
  return { ok: true, number: row.id, total };
}

/* ── Everything below is only for the signed-in shop owner ── */

const Customer = z.object({
  name: z.string().trim().min(2, "Enter the customer's name.").max(80, "That name is too long."),
  phone,
  address: z.string().trim().max(300, "That address is too long.").default(""),
  note: z.string().trim().max(1000, "That note is too long.").default(""),
});
const Costs = z.object({ item_cost: optionalCost, shipping_cost: optionalCost, tax_cost: optionalCost });
const paidAmount = z.preprocess((v) => (v === "" || v == null ? 0 : v), z.coerce.number("Enter the amount paid.").min(0, "Amounts cannot be below 0.").max(10_000_000, "That amount is too large.")).transform((v) => Math.round(v * 100) / 100);
const method = z.enum(PAY_METHODS, "Choose how it was paid.");
const Goods = z.object({
  discount: whole, delivery_fee: whole,
  lines: z.array(z.object({
    file: z.string().regex(/^photo-\d{1,4}$/).optional(), // the form field with its photo
    from: z.number().int().min(0).optional(), // its place in the saved order, when changing one
    sizeId: z.number().int().positive().optional(),
    name: z.string().trim().max(120, "That item name is too long.").default(""),
    size: z.string().trim().max(20, "That size name is too long.").default(""),
    link, price,
    n: z.coerce.number("Enter how many pieces.").int("Enter whole pieces.").min(1, "Each item needs at least 1 piece.").max(500, "That is too many pieces."),
  })).min(1, "Add at least one item.").max(40),
});
const NewOrder = z.object({ ...Customer.shape, ...Costs.shape, ...Goods.shape, key: z.uuid(), day: pastDay, prepaid: paidAmount, method });

/** Looks up names and adds up the total. old = the lines saved before, when an order is changed. */
async function readGoods(q: Query, g: z.infer<typeof Goods>, form: Record<string, unknown>, old: OrderLine[] = []) {
  const lines: OrderLine[] = [];
  for (const l of g.lines) {
    const was = l.from === undefined ? undefined : old[l.from];
    if (l.sizeId) {
      if (was?.sizeId === l.sizeId) { lines.push({ ...was, n: l.n, price: l.price }); continue; }
      const s = (await q<{ name: string; size: string }>("select i.name, s.size from item_sizes s join items i on i.id = s.item_id where s.id = $1", [l.sizeId])).at(0);
      if (!s) throw new UserError("That stock item no longer exists.");
      lines.push({ ...s, n: l.n, price: l.price, sizeId: l.sizeId });
    } else {
      if (l.name.length < 2) throw new UserError("Enter a name for every item.");
      const web = was && !was.sizeId && was.name === l.name ? { id: was.id, color: was.color } : {};
      const photo = (l.file && await savePhoto(q, form[l.file])) || was?.photo;
      lines.push({ ...web, ...(photo && { photo }), name: l.name, size: l.size || undefined, link: l.link || undefined, n: l.n, price: l.price });
    }
  }
  const items = lines.reduce((a, l) => a + l.n * l.price, 0), total = items - g.discount + g.delivery_fee;
  if (g.discount > items) throw new UserError("The discount is more than the items, which come to {total}.", { total: { br: items } });
  if (total > 2e9) throw new UserError("That total is too large.");
  return { lines, total };
}

const dropPhotos = (q: Query, gone: OrderLine[]) => q("delete from photos where id = any($1::int[])", [gone.flatMap((l) => l.photo ?? [])]);

export async function createShopOrder(raw: Record<string, unknown>): Promise<number> {
  const o = NewOrder.parse(raw);
  return transaction(async (q) => {
    const { lines, total } = await readGoods(q, o, raw);
    if (o.prepaid > total) throw new UserError("The prepayment is more than the order total of {total}.", { total: { br: total } });
    const row = (await q<{ id: number }>(
      `insert into orders (request_key, created_at, source, name, phone, address, note, lines, total, item_cost, shipping_cost, tax_cost, discount, delivery_fee)
       values ($1, ${atDay("$2")}, 'shop', $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13) on conflict (request_key) do nothing returning id`,
      [o.key, o.day, o.name, o.phone, o.address, o.note, JSON.stringify(lines), total, o.item_cost, o.shipping_cost, o.tax_cost, o.discount, o.delivery_fee])).at(0);
    if (!row) { // the form was sent twice
      await dropPhotos(q, lines);
      return (await q<{ id: number }>("select id from orders where request_key = $1", [o.key]))[0].id;
    }
    await takeStock(q, row.id, fromStock(lines));
    if (o.prepaid) await q(`insert into payments (order_id, at, amount, method) values ($1, ${atDay("$2")}, $3, $4)`, [row.id, o.day, o.prepaid, o.method]);
    return row.id;
  });
}

const ORDERS = `select o.id, o.created_at, o.delivered_at, o.source, o.name, o.phone, o.address, o.note, o.lines, o.discount, o.delivery_fee, o.total, o.status,
    o.item_cost::float8 as item_cost, o.shipping_cost::float8 as shipping_cost, o.tax_cost::float8 as tax_cost, st.stock_cost, st.stock_shipping, st.stock_tax,
    (select jsonb_object_agg(s.id, i.photo) from jsonb_array_elements(o.lines) l join item_sizes s on s.id = (l->>'sizeId')::int join items i on i.id = s.item_id where i.photo is not null) as stock_photos,
    (select coalesce(sum(amount), 0)::float8 from payments where order_id = o.id) as paid
  from orders o cross join lateral (
    select coalesce(-sum(qty * unit_cost), 0)::float8 as stock_cost, coalesce(-sum(qty * unit_shipping), 0)::float8 as stock_shipping, coalesce(-sum(qty * unit_tax), 0)::float8 as stock_tax
    from stock_moves where order_id = o.id) st`;

/** Orders that need something done. Costs only matter once the item is bought. */
const TODO = {
  due: "o.status <> 'cancelled' and o.total > o.paid",
  costs: "o.status in ('ordered', 'arrived', 'delivered') and o.item_cost is null and exists (select 1 from jsonb_array_elements(o.lines) l where l->>'sizeId' is null)",
  refund: "o.status = 'cancelled' and o.paid > 0",
};
export type Todo = keyof typeof TODO;
export const isTodo = (v: unknown): v is Todo => typeof v === "string" && Object.hasOwn(TODO, v);

/** The last 9 digits, so 0911 22 33 44 and +251911223344 are the same customer. */
export const samePhone = (p: string) => p.replace(/\D/g, "").slice(-9);
const DIGITS = "right(regexp_replace(o.phone, '\\D', '', 'g'), 9)";

/** limit = null gives all of them. */
export function listOrders(show?: Status | Todo, search = "", limit: number | null = 200) {
  const digits = /^[+\d\s()-]+$/.test(search) && samePhone(search).length === 9 ? samePhone(search) : null;
  return query<Order>(`select * from (${ORDERS}) o where ${isTodo(show) ? TODO[show] : "($1::text is null or o.status = $1)"} and ($2 = '' or ${DIGITS} = $3 or strpos(lower(o.name || ' ' || o.phone || ' ' || o.id), lower($2)) > 0) and ($1::text is null or true)
    order by o.id desc limit $4`, [show ?? null, search, digits, limit]);
}

export async function todoCounts() {
  const [r] = await query<Record<Todo, number> & { owed: number }>(`select ${Object.entries(TODO).map(([k, sql]) => `(count(*) filter (where ${sql}))::int as ${k}`).join(", ")},
    coalesce(sum(o.total - o.paid) filter (where ${TODO.due}), 0)::float8 as owed from (${ORDERS}) o`);
  return r;
}

export type Customer = { name: string; phone: string; address: string; orders: number };
/** Earlier customers with their latest details, to fill in a new order. */
export const knownCustomers = () =>
  query<Customer>(`select distinct on (d) name, phone, address, (count(*) over (partition by d))::int as orders from (select o.*, ${DIGITS} as d from orders o where o.status <> 'cancelled') o order by d, id desc limit 2000`);
export const ordersBy = async (phone: string) => (await query<{ n: number }>(`select count(*)::int as n from orders o where ${DIGITS} = $1`, [samePhone(phone)]))[0].n;
export const getOrder = async (id: number) => (await query<Order>(`${ORDERS} where o.id = $1`, [id])).at(0);

export async function countOrders() {
  const rows = await query<{ status: Status; n: number }>("select status, count(*)::int as n from orders group by status");
  return Object.fromEntries(STATUSES.map((s) => [s, rows.find((r) => r.status === s)?.n ?? 0])) as Record<Status, number>;
}

/** What an order cost and earned. missing = something was bought for it, but the price is not filled in yet. */
export function sums(o: Order) {
  const item = (o.item_cost ?? 0) + o.stock_cost, shipping = (o.shipping_cost ?? 0) + o.stock_shipping, tax = (o.tax_cost ?? 0) + o.stock_tax;
  return { item, shipping, tax, profit: o.total - item - shipping - tax, missing: o.item_cost === null && o.lines.some((l) => !l.sizeId) };
}

async function lock(q: Query, id: number) {
  const o = (await q<{ status: Status; total: number; lines: OrderLine[] }>("select status, total, lines from orders where id = $1 for update", [id])).at(0);
  if (!o) throw new UserError("That order no longer exists.");
  return o;
}

/** Cancelling puts stock pieces back. Reopening takes them again. */
export async function updateStatus(id: number, status: Status) {
  await transaction(async (q) => {
    const o = await lock(q, id);
    if (o.status === status) return;
    await q(`update orders set status = $2,
        ordered_at = case when $2 = 'pending' then null when $2 = 'cancelled' then ordered_at else coalesce(ordered_at, now()) end,
        delivered_at = case when $2 = 'delivered' then now() end where id = $1`, [id, status]);
    if (status === "cancelled") await returnStock(q, id);
    if (o.status === "cancelled") await takeStock(q, id, fromStock(o.lines));
  });
}

/** Changes what is on an order. Its stock goes back first, then the new pieces are taken. */
export async function editGoods(id: number, raw: Record<string, unknown>) {
  const g = Goods.parse(raw);
  await transaction(async (q) => {
    const o = await lock(q, id);
    if (o.status === "delivered" || o.status === "cancelled") throw new UserError(`This order is ${o.status}. Change its status to Arrived first, then change the items.`);
    const { lines, total } = await readGoods(q, g, raw, o.lines);
    const [{ paid }] = await q<{ paid: number }>("select coalesce(sum(amount), 0)::float8 as paid from payments where order_id = $1", [id]);
    if (total < paid) throw new UserError("The customer has already paid {paid}. Give the extra money back first.", { paid: { br: paid } });
    const held = (all: OrderLine[]) => {
      const sum = new Map<number, number>();
      for (const s of fromStock(all)) sum.set(s.sizeId, (sum.get(s.sizeId) ?? 0) + s.n);
      return [...sum].sort((a, b) => a[0] - b[0]);
    };
    if (JSON.stringify(held(o.lines)) !== JSON.stringify(held(lines))) {
      // All sizes are locked in one go, in the same order as everywhere else.
      await q("select id from item_sizes where id = any($1::int[]) order by id for update", [[...held(o.lines), ...held(lines)].map((s) => s[0])]);
      await returnStock(q, id);
      await takeStock(q, id, fromStock(lines));
    }
    await q("update orders set lines = $2::jsonb, discount = $3, delivery_fee = $4, total = $5 where id = $1", [id, JSON.stringify(lines), g.discount, g.delivery_fee, total]);
    await dropPhotos(q, o.lines.filter((l) => !lines.some((x) => x.photo === l.photo)));
  });
}

/** For an ordered item that turns out to be in the inventory already. */
export async function fillFromStock(id: number, index: number, sizeId: number) {
  await transaction(async (q) => {
    const o = await lock(q, id), line = o.lines.at(index);
    if (!line || line.sizeId) throw new UserError("That item already comes from stock.");
    if (o.status === "cancelled") throw new UserError("This order is cancelled.");
    await takeStock(q, id, [{ sizeId, n: line.n }]);
    await q("update orders set lines = $2::jsonb where id = $1", [id, JSON.stringify(o.lines.map((l) => (l === line ? { ...l, sizeId } : l)))]);
  });
}

export async function saveCosts(id: number, raw: unknown) {
  const c = Costs.parse(raw);
  await query("update orders set item_cost = $2, shipping_cost = $3, tax_cost = $4 where id = $1", [id, c.item_cost, c.shipping_cost, c.tax_cost]);
}

export async function saveCustomer(id: number, raw: Record<string, unknown>) {
  const c = Customer.parse(raw), delivered = raw.delivered ? pastDay.parse(raw.delivered) : null;
  await transaction(async (q) => {
    await q("update orders set name = $2, phone = $3, address = $4, note = $5 where id = $1", [id, c.name, c.phone, c.address, c.note]);
    if (delivered) await q(`update orders set delivered_at = ${atDay("$2")} where id = $1 and status = 'delivered' and (delivered_at at time zone '${SHOP.timeZone}')::date <> $2::date`, [id, delivered]);
  });
}

export type Payment = { id: number; at: Date; amount: number; method: string };
export const listPayments = (id: number) => query<Payment>("select id, at, amount::float8 as amount, method from payments where order_id = $1 order by id", [id]);

const Pay = z.object({ amount: paidAmount, method, day: pastDay, type: z.enum(["paid", "refund"]) });
export async function addPayment(id: number, raw: unknown) {
  const p = Pay.parse(raw);
  if (!p.amount) throw new UserError("Enter the amount.");
  await transaction(async (q) => {
    const o = await lock(q, id);
    const [{ paid }] = await q<{ paid: number }>("select coalesce(sum(amount), 0)::float8 as paid from payments where order_id = $1", [id]);
    if (p.type === "refund" && p.amount > paid) throw new UserError("The customer has only paid {paid}.", { paid: { br: paid } });
    if (p.type === "paid" && o.status === "cancelled") throw new UserError("This order is cancelled.");
    if (p.type === "paid" && p.amount > o.total - paid) throw new UserError("Only {owed} is still owed.", { owed: { br: o.total - paid } });
    await q(`insert into payments (order_id, at, amount, method) values ($1, ${atDay("$2")}, $3, $4)`, [id, p.day, p.type === "refund" ? -p.amount : p.amount, p.method]);
  });
}
export const deletePayment = (orderId: number, id: number) => query("delete from payments where id = $1 and order_id = $2", [id, orderId]);
