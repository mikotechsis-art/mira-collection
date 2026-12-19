import "server-only";
import { z } from "zod";
import { query, transaction, UserError, type Query } from "./db";
import { isDay, today } from "./dates";
import { SHOP } from "./products";

// Stock is never stored as one number. Every piece in or out is a row in stock_moves, so the
// count and the value can be worked out for any day. Pieces leave at the average cost of that
// size, which keeps profit right when the same item was bought at different prices.

const BIG = 10_000_000;
const blankAs = (empty: unknown) => (v: unknown) => (v === "" || v == null ? empty : v);
const amount = z.coerce.number("Enter amounts as numbers.").min(0, "Amounts cannot be below 0.").max(BIG, "That amount is too large.");
export const cost = z.preprocess(blankAs(0), amount);
export const optionalCost = z.preprocess(blankAs(null), z.union([z.null(), amount]));
export const price = z.preprocess(blankAs(undefined), z.coerce.number("Enter the selling price.").int("Use whole Br for selling prices.").min(0, "Amounts cannot be below 0.").max(BIG, "That amount is too large."));
export const whole = z.preprocess(blankAs(0), z.coerce.number("Enter amounts as numbers.").int("Use whole numbers.").min(0, "Amounts cannot be below 0.").max(BIG, "That amount is too large."));
export const link = z.string().trim().max(1000, "That link is too long.").refine((v) => !v || /^https?:\/\/\S+$/i.test(v), "A link must start with https://").default("");
export const pastDay = z.string("Choose a date.").refine(isDay, "Choose a date.").refine((d) => d <= today(), "The date cannot be in the future.");
/** SQL for a chosen day: now if it is today, otherwise noon on that day. */
export const atDay = (p: string) => `(case when ${p}::date = (now() at time zone '${SHOP.timeZone}')::date then now() else (${p}::date + time '12:00') at time zone '${SHOP.timeZone}' end)`;

const Details = z.object({
  name: z.string().trim().min(2, "Enter the item name.").max(120, "That name is too long."),
  category: z.string().trim().max(60, "That category is too long.").default(""),
  link, price,
  low_at: z.preprocess(blankAs(2), whole),
});
const Batch = z.object({
  day: pastDay, unit_cost: cost, unit_shipping: cost, unit_tax: cost,
  sizes: z.array(z.object({
    size: z.string().trim().min(1, "Enter a size, or write One size.").max(20, "That size name is too long."),
    qty: z.preprocess(blankAs(0), z.coerce.number("Enter how many pieces.").int("Enter whole pieces.").min(0, "Pieces cannot be below 0.").max(10_000, "That is too many pieces.")),
  })).max(40),
});

/** Checks the first bytes, so only real pictures are stored. */
function pictureType(b: Uint8Array) {
  const s = String.fromCharCode(...b.subarray(0, 12));
  if (s.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (s.startsWith("\x89PNG")) return "image/png";
  return s.startsWith("RIFF") && s.slice(8) === "WEBP" ? "image/webp" : null;
}
export async function savePhoto(q: Query, file: unknown) {
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > 900_000) throw new UserError("That photo is too large. Choose a smaller one.");
  const data = Buffer.from(await file.arrayBuffer()), type = pictureType(data);
  if (!type) throw new UserError("Choose a JPG, PNG or WebP photo.");
  const [row] = await q<{ id: number }>("insert into photos (type, data) values ($1, $2) returning id", [type, data]);
  return row.id;
}
export const getPhoto = async (id: number) => (await query<{ type: string; data: Uint8Array }>("select type, data from photos where id = $1", [id])).at(0);

async function receive(q: Query, itemId: number, batch: z.infer<typeof Batch>) {
  const sizes = batch.sizes.filter((s) => s.qty > 0);
  if (new Set(sizes.map((s) => s.size.toLowerCase())).size !== sizes.length) throw new UserError("The same size is listed twice.");
  for (const s of sizes) {
    const [same] = await q<{ id: number }>("select id from item_sizes where item_id = $1 and lower(size) = lower($2)", [itemId, s.size]);
    const id = same?.id ?? (await q<{ id: number }>("insert into item_sizes (item_id, size) values ($1, $2) returning id", [itemId, s.size]))[0].id;
    if (same) await q("select id from item_sizes where id = $1 for update", [id]);
    await q(`insert into stock_moves (size_id, at, kind, qty, unit_cost, unit_shipping, unit_tax) values ($1, ${atDay("$2")}, 'receive', $3, $4, $5, $6)`,
      [id, batch.day, s.qty, batch.unit_cost, batch.unit_shipping, batch.unit_tax]);
  }
  return sizes.length;
}

export async function addItem(raw: Record<string, unknown>) {
  const item = Details.parse(raw), batch = Batch.parse(raw), visible = raw.visible === "yes";
  return transaction(async (q) => {
    const photo = await savePhoto(q, raw.photo);
    if (visible && !photo) throw new UserError("Add a photo first, so customers can see it.");
    const [row] = await q<{ id: number }>("insert into items (name, category, link, price, photo, visible, low_at) values ($1, $2, $3, $4, $5, $6, $7) returning id", [item.name, item.category, item.link, item.price, photo, visible, item.low_at]);
    await receive(q, row.id, batch);
    return row.id;
  });
}

export async function editItem(id: number, raw: Record<string, unknown>) {
  const item = Details.parse(raw);
  await transaction(async (q) => {
    const old = (await q<{ photo: number | null }>("select photo from items where id = $1 for update", [id])).at(0);
    if (!old) throw new UserError("That item no longer exists.");
    const photo = await savePhoto(q, raw.photo);
    await q("update items set name = $2, category = $3, link = $4, price = $5, photo = coalesce($6::int, photo), low_at = $7 where id = $1", [id, item.name, item.category, item.link, item.price, photo, item.low_at]);
    if (photo && old.photo) await q("delete from photos where id = $1", [old.photo]);
  });
}

export async function receiveStock(id: number, raw: Record<string, unknown>) {
  const batch = Batch.parse(raw);
  await transaction(async (q) => {
    if (!(await q("select id from items where id = $1 for update", [id])).length) throw new UserError("That item no longer exists.");
    if (!(await receive(q, id, batch))) throw new UserError("Enter how many pieces came in.");
    await q("update items set archived = false where id = $1", [id]);
  });
}

export async function archiveItem(id: number, archived: boolean) {
  await transaction(async (q) => {
    await q("select id from items where id = $1 for update", [id]);
    const [{ n }] = await q<{ n: number }>("select coalesce(sum(m.qty), 0)::int as n from item_sizes s join stock_moves m on m.size_id = s.id where s.item_id = $1", [id]);
    if (archived && n) throw new UserError("This item still has stock. Correct the stock to 0 first.");
    await q("update items set archived = $2, visible = false where id = $1", [id, archived]);
  });
}

type Held = { qty: number; cost: number; shipping: number; tax: number; last: Date | null };
/** Locks one size until the transaction ends, then counts it. */
async function held(q: Query, sizeId: number): Promise<Held & { label: string }> {
  const size = (await q<{ label: string }>("select i.name || ' (' || s.size || ')' as label from item_sizes s join items i on i.id = s.item_id where s.id = $1 for update of s", [sizeId])).at(0);
  if (!size) throw new UserError("That stock item no longer exists.");
  const [h] = await q<Held>(`select coalesce(sum(qty), 0)::int as qty, max(at) as last,
      coalesce(sum(qty * unit_cost) / nullif(sum(qty), 0), 0)::float8 as cost,
      coalesce(sum(qty * unit_shipping) / nullif(sum(qty), 0), 0)::float8 as shipping,
      coalesce(sum(qty * unit_tax) / nullif(sum(qty), 0), 0)::float8 as tax
    from stock_moves where size_id = $1`, [sizeId]);
  return { ...h, ...size };
}

/** Takes pieces for an order. Runs inside the order's own transaction. */
export async function takeStock(q: Query, orderId: number, wanted: { sizeId: number; n: number }[]) {
  const sum = new Map<number, number>();
  for (const w of wanted) sum.set(w.sizeId, (sum.get(w.sizeId) ?? 0) + w.n);
  // Same order every time, so two orders saved together never wait on each other.
  for (const [sizeId, n] of [...sum].sort((a, b) => a[0] - b[0])) {
    const h = await held(q, sizeId);
    if (h.qty < n) throw new UserError(h.qty ? "Only {n} left of {item}." : "{item} is sold out.", { n: h.qty, item: h.label });
    // Never dated before the stock came in, or an old day would show less than 0 pieces.
    await q(`insert into stock_moves (size_id, at, kind, qty, unit_cost, unit_shipping, unit_tax, order_id)
      select $1::int, greatest(o.created_at, $2::timestamptz), 'sale', $3::int, $4::numeric, $5::numeric, $6::numeric, o.id from orders o where o.id = $7`,
      [sizeId, h.last, -n, h.cost, h.shipping, h.tax, orderId]);
  }
}
/** Puts an order's pieces back at the cost they left with. */
export async function returnStock(q: Query, orderId: number) {
  await q("select id from item_sizes where id in (select size_id from stock_moves where order_id = $1) order by id for update", [orderId]);
  await q(`insert into stock_moves (size_id, kind, qty, unit_cost, unit_shipping, unit_tax, order_id)
    select size_id, 'return', -sum(qty), sum(qty * unit_cost) / sum(qty), sum(qty * unit_shipping) / sum(qty), sum(qty * unit_tax) / sum(qty), order_id
    from stock_moves where order_id = $1 group by size_id, order_id having sum(qty) < 0`, [orderId]);
}

const Count = z.object({
  sizeId: z.coerce.number("Choose a size.").int().positive(),
  count: z.preprocess(blankAs(undefined), z.coerce.number("Enter the number you counted.").int("Enter whole pieces.").min(0, "Pieces cannot be below 0.").max(10_000, "That is too many pieces.")),
  note: z.string().trim().min(2, "Write a short reason, such as damaged.").max(200, "That reason is too long."),
});
export async function correctStock(raw: unknown) {
  const { sizeId, count, note } = Count.parse(raw);
  await transaction(async (q) => {
    const h = await held(q, sizeId);
    if (count === h.qty) throw new UserError("The stock of {item} is already {n}.", { item: h.label, n: count });
    if (!h.qty) throw new UserError("Nothing is in stock for this size. Use Add stock, so its cost is saved too.");
    await q("insert into stock_moves (size_id, kind, qty, unit_cost, unit_shipping, unit_tax, note) values ($1, 'adjust', $2, $3, $4, $5, $6)", [sizeId, count - h.qty, h.cost, h.shipping, h.tax, note]);
  });
}

/** Removes a wrong entry. Only the latest one for a size, because later ones were priced from it. */
export async function undoMove(id: number) {
  await transaction(async (q) => {
    const m = (await q<{ size_id: number; kind: string }>("select size_id, kind from stock_moves where id = $1", [id])).at(0);
    if (!m || (m.kind !== "receive" && m.kind !== "adjust")) throw new UserError("That entry cannot be removed.");
    await held(q, m.size_id);
    const [{ last }] = await q<{ last: number }>("select max(id) as last from stock_moves where size_id = $1", [m.size_id]);
    if (last !== id) throw new UserError("Stock changed after this entry, so it can no longer be removed. Use Correct the count instead.");
    await q("delete from stock_moves where id = $1", [id]);
  });
}

export type Item = {
  id: number; name: string; category: string; link: string; price: number; photo: number | null; archived: boolean; visible: boolean; low_at: number;
  sizes: { id: number; size: string; qty: number }[]; qty: number; value: number;
  unit_cost: number; unit_shipping: number; unit_tax: number; sold: number; sold_for: number;
};
// With nothing left in stock, the costs shown are those of the last delivery.
const ITEMS = `
with per_size as (
  select s.id, s.item_id, s.size, coalesce(sum(m.qty), 0)::int as qty, coalesce(sum(m.qty * m.unit_cost), 0) as c, coalesce(sum(m.qty * m.unit_shipping), 0) as sh, coalesce(sum(m.qty * m.unit_tax), 0) as t
  from item_sizes s left join stock_moves m on m.size_id = s.id group by s.id
), stock as (
  select item_id, sum(qty)::int as qty, sum(c) as c, sum(sh) as sh, sum(t) as t, jsonb_agg(jsonb_build_object('id', id, 'size', size, 'qty', qty) order by id) as sizes from per_size group by item_id
), latest as (
  select distinct on (s.item_id) s.item_id, m.unit_cost, m.unit_shipping, m.unit_tax from stock_moves m join item_sizes s on s.id = m.size_id where m.kind = 'receive' order by s.item_id, m.id desc
), sold as (
  select s.item_id, sum((l->>'n')::int)::int as n, sum((l->>'n')::int * (l->>'price')::int)::float8 as amount
  from orders o cross join jsonb_array_elements(o.lines) l join item_sizes s on s.id = (l->>'sizeId')::int where o.status = 'delivered' group by s.item_id
)
select i.id, i.name, i.category, i.link, i.price, i.photo, i.archived, i.visible, i.low_at, coalesce(st.sizes, '[]'::jsonb) as sizes, coalesce(st.qty, 0) as qty,
  coalesce(st.c + st.sh + st.t, 0)::float8 as value,
  coalesce(st.c / nullif(st.qty, 0), la.unit_cost, 0)::float8 as unit_cost,
  coalesce(st.sh / nullif(st.qty, 0), la.unit_shipping, 0)::float8 as unit_shipping,
  coalesce(st.t / nullif(st.qty, 0), la.unit_tax, 0)::float8 as unit_tax,
  coalesce(so.n, 0) as sold, coalesce(so.amount, 0)::float8 as sold_for
from items i left join stock st on st.item_id = i.id left join latest la on la.item_id = i.id left join sold so on so.item_id = i.id`;

export const listItems = (search = "", archived = false) =>
  query<Item>(`${ITEMS} where i.archived = $2 and ($1 = '' or strpos(lower(i.name || ' ' || i.category), lower($1)) > 0) order by i.id desc`, [search, archived]);
/** How many items in use have run out, or are down to their warning number. */
export async function stockAlerts() {
  const [r] = await query<{ low: number; out: number }>(`select count(*) filter (where qty > 0 and qty <= low_at)::int as low, count(*) filter (where qty <= 0)::int as out
    from (select i.low_at, coalesce(sum(m.qty), 0) as qty from items i left join item_sizes s on s.item_id = i.id left join stock_moves m on m.size_id = s.id where not i.archived group by i.id) x`);
  return r;
}
export const getItem = async (id: number) => (await query<Item>(`${ITEMS} where i.id = $1`, [id])).at(0);

export type Move = { id: number; size: string; at: Date; kind: "receive" | "sale" | "return" | "adjust"; qty: number; unit_cost: number; unit_shipping: number; unit_tax: number; order_id: number | null; note: string; latest: boolean };
export const listMoves = (itemId: number) =>
  query<Move>(`select m.id, s.size, m.at, m.kind, m.qty, m.unit_cost::float8 as unit_cost, m.unit_shipping::float8 as unit_shipping, m.unit_tax::float8 as unit_tax, m.order_id, m.note,
      m.id = max(m.id) over (partition by m.size_id) as latest
    from stock_moves m join item_sizes s on s.id = m.size_id where s.item_id = $1 order by m.id desc limit 200`, [itemId]);

export type StockChoice = { sizeId: number; name: string; size: string; qty: number; price: number };
/** With an order id, the pieces that order already holds count as free, so it can be changed. */
export const stockChoices = (orderId = 0) =>
  query<StockChoice>(`select s.id as "sizeId", i.name, s.size, (sum(m.qty) filter (where m.order_id is distinct from $1::int))::int as qty, i.price from items i join item_sizes s on s.item_id = i.id join stock_moves m on m.size_id = s.id
    where not i.archived group by s.id, i.id having sum(m.qty) filter (where m.order_id is distinct from $1::int) > 0 order by i.name, s.id`, [orderId]);
