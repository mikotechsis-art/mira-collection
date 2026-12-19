import "server-only";
import { query, transaction, UserError } from "./db";
import { PRODUCTS, type Product } from "./products";

// What customers can see: inventory items the owner switched on, then the sample products.
// Costs, Shein links and hidden items never leave the server.

/** The shop's id for an inventory item, such as stock-12. */
const PREFIX = "stock-";
export const itemIdOf = (id: string) => (/^stock-\d{1,9}$/.test(id) ? Number(id.slice(PREFIX.length)) : null);

export async function samplesShown(q = query) {
  const [row] = await q<{ value: string }>("select value from settings where key = 'samples'");
  return row?.value !== "no";
}
export const showSamples = (on: boolean) =>
  query("insert into settings (key, value) values ('samples', $1) on conflict (key) do update set value = excluded.value", [on ? "yes" : "no"]);

export async function showItem(id: number, on: boolean) {
  await transaction(async (q) => {
    const item = (await q<{ photo: number | null; archived: boolean }>("select photo, archived from items where id = $1 for update", [id])).at(0);
    if (!item) throw new UserError("That item no longer exists.");
    if (on && item.archived) throw new UserError("This item is archived. Bring it back first.");
    if (on && !item.photo) throw new UserError("Add a photo first, so customers can see it.");
    await q("update items set visible = $2 where id = $1", [id, on]);
  });
}

type Row = { id: number; name: string; category: string; price: number; photo: number; sizes: { size: string; qty: number }[] };
export async function getShop(): Promise<{ products: Product[]; samples: boolean }> {
  const [rows, samples] = await Promise.all([
    query<Row>(`select i.id, i.name, i.category, i.price, i.photo,
        coalesce(jsonb_agg(jsonb_build_object('size', s.size, 'qty', s.qty) order by s.id) filter (where s.qty > 0), '[]'::jsonb) as sizes
      from items i left join (select s.id, s.item_id, s.size, sum(m.qty)::int as qty from item_sizes s join stock_moves m on m.size_id = s.id group by s.id) s on s.item_id = i.id
      where i.visible and not i.archived and i.photo is not null group by i.id order by i.id desc`),
    samplesShown(),
  ]);
  const items = rows.map((r): Product => ({
    id: PREFIX + r.id, name: r.name, type: r.category || "Other", price: r.price, colors: {}, about: "", photo: `/photo/${r.photo}`,
    sizes: r.sizes.map((s) => s.size), stock: Object.fromEntries(r.sizes.map((s) => [s.size, s.qty])),
  }));
  return { products: samples ? [...items, ...PRODUCTS] : items, samples };
}

/** A photo, only while its item is in the shop. */
export const shopPhoto = async (id: number) =>
  (await query<{ type: string; data: Uint8Array }>("select p.type, p.data from photos p join items i on i.photo = p.id where p.id = $1 and i.visible and not i.archived", [id])).at(0);
