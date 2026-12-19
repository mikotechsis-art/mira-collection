import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { words, type Key, type Vars } from "./words";

// With DATABASE_URL set, everything goes to Postgres. Without it the data is kept in the
// .data folder by PGlite (Postgres in a file), which suits one computer only.

type Row = Record<string, unknown>;
export type Query = <T extends Row>(sql: string, params?: unknown[]) => Promise<T[]>;
type Db = { query: Query; transaction: <T>(work: (q: Query) => Promise<T>) => Promise<T> };

// Safe to run on every start: it adds what is missing and keeps existing data.
// Selling prices are whole Br. Costs may have cents, and are kept per piece with 4 decimals.
const SCHEMA = `
select pg_advisory_xact_lock(40917);
create table if not exists orders (
  id integer generated always as identity (start with 1001) primary key,
  request_key uuid not null unique,
  created_at timestamptz not null default now(),
  name text not null,
  phone text not null,
  address text not null,
  lines jsonb not null,
  total integer not null,
  status text not null default 'pending'
);
alter table orders alter column status set default 'pending';
alter table orders add column if not exists source text not null default 'website';
alter table orders add column if not exists note text not null default '';
alter table orders add column if not exists item_cost numeric(12,2);
alter table orders add column if not exists shipping_cost numeric(12,2);
alter table orders add column if not exists tax_cost numeric(12,2);
alter table orders add column if not exists ordered_at timestamptz;
alter table orders add column if not exists delivered_at timestamptz;
update orders set status = 'pending' where status in ('new', 'confirmed');
update orders set delivered_at = created_at where status = 'delivered' and delivered_at is null;
create table if not exists payments (
  id integer generated always as identity primary key,
  order_id integer not null references orders(id),
  at timestamptz not null default now(),
  amount numeric(12,2) not null check (amount <> 0),
  method text not null default ''
);
create index if not exists payments_order on payments (order_id);
create table if not exists photos (
  id integer generated always as identity primary key,
  type text not null,
  data bytea not null
);
create table if not exists items (
  id integer generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null,
  category text not null default '',
  link text not null default '',
  price integer not null,
  photo integer references photos(id),
  archived boolean not null default false
);
alter table items add column if not exists posted_at timestamptz;
create table if not exists item_sizes (
  id integer generated always as identity primary key,
  item_id integer not null references items(id),
  size text not null,
  unique (item_id, size)
);
create table if not exists stock_moves (
  id integer generated always as identity primary key,
  size_id integer not null references item_sizes(id),
  at timestamptz not null default now(),
  kind text not null check (kind in ('receive', 'sale', 'return', 'adjust')),
  qty integer not null check (qty <> 0),
  unit_cost numeric(14,4) not null,
  unit_shipping numeric(14,4) not null,
  unit_tax numeric(14,4) not null,
  order_id integer references orders(id),
  note text not null default ''
);
create index if not exists stock_moves_size on stock_moves (size_id);
create index if not exists stock_moves_order on stock_moves (order_id);
alter table items add column if not exists visible boolean not null default false;
alter table items add column if not exists low_at integer not null default 2;
alter table orders add column if not exists discount integer not null default 0;
alter table orders add column if not exists delivery_fee integer not null default 0;
create table if not exists settings (
  key text primary key,
  value text not null
);
create table if not exists expenses (
  id integer generated always as identity primary key,
  day date not null,
  kind text not null,
  amount numeric(12,2) not null check (amount > 0),
  note text not null default ''
);
alter table expenses drop constraint if exists expenses_kind_check;`;

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 5 });
    pool.on("error", (e) => console.error("Postgres connection error", e));
    await pool.query(SCHEMA);
    return {
      query: async <T extends Row>(sql: string, params?: unknown[]) => (await pool.query<T>(sql, params)).rows,
      async transaction(work) {
        const client = await pool.connect();
        try {
          await client.query("begin");
          const result = await work(async <T extends Row>(sql: string, params?: unknown[]) => (await client.query<T>(sql, params)).rows);
          await client.query("commit");
          return result;
        } catch (e) {
          await client.query("rollback").catch(() => {});
          throw e;
        } finally { client.release(); }
      },
    };
  }
  if (process.env.VERCEL || process.env.RENDER) throw new Error("Set DATABASE_URL: this host does not keep files, so orders would be lost.");
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(process.env.SHOP_DATA_DIR || path.join(process.cwd(), ".data"), "orders");
  mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.exec(SCHEMA);
  return {
    query: async <T extends Row>(sql: string, params?: unknown[]) => (await db.query<T>(sql, params as unknown[])).rows,
    transaction: (work) => db.transaction((tx) => work(async <T extends Row>(sql: string, params?: unknown[]) => (await tx.query<T>(sql, params as unknown[])).rows)),
  };
}

// Kept on globalThis so hot reload does not open the same files twice.
const store = globalThis as typeof globalThis & { shopDb?: Promise<Db>; shopSchema?: string };
function open() {
  // While developing, a changed SCHEMA is added to the database that is already open.
  if (store.shopDb && store.shopSchema !== SCHEMA) {
    store.shopDb = store.shopDb.then(async (db) => {
      await db.transaction(async (q) => { for (const part of SCHEMA.split(";\n")) await q(part); });
      return db;
    });
  } else store.shopDb ??= connect();
  store.shopSchema = SCHEMA;
  return store.shopDb = store.shopDb.catch((e) => { store.shopDb = undefined; throw e; });
}

export async function query<T extends Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await open()).query<T>(sql, params);
}
/** Saves all of the work, or none of it. */
export async function transaction<T>(work: (q: Query) => Promise<T>): Promise<T> {
  return (await open()).transaction(work);
}

/** A problem the person can fix. They are shown the text in their own language. */
export class UserError extends Error {
  constructor(readonly text: Key, readonly vars: Vars = {}) { super(words("en", {}).say(text, vars)); }
}
