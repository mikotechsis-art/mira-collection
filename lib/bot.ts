import "server-only";
import { createHmac } from "node:crypto";
import { same } from "./auth";
import { UserError } from "./db";
import { before, dayOf, ranges, showDay } from "./dates";
import { exportFile } from "./export";
import { getItem, listItems, stockAlerts, type Item } from "./inventory";
import { countOrders, getOrder, isTodo, listOrders, listPayments, sums, todoCounts, updateStatus, type Order, type Todo } from "./orders";
import { br, SHOP } from "./products";
import { listExpenses, profit, report, taxPaid } from "./reports";
import { EXPENSE_KINDS, LABEL, NEXT, STATUSES, type ExpenseKind, type Status } from "./status";
import { alertsOn, isRemembered, rememberedPeople, setAlerts, telegramReady } from "./telegram";

// The bot's chat. Only Telegram accounts that gave the admin password in the mini app get any data.

const token = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
const API = process.env.TELEGRAM_API ?? "https://api.telegram.org"; // only changed by tests
/** Telegram sends this with every message, so nobody else can talk to the bot's address. scripts/telegram.mjs makes the same one. */
const secret = () => createHmac("sha256", token()).update("webhook").digest("hex");
export const fromTelegram = (given: string | null) => telegramReady() && !!given && same(Buffer.from(secret()), Buffer.from(given));

type Button = { text: string; callback_data: string } | { text: string; web_app: { url: string } };
type View = { text: string; rows: Button[][] };
type Update = {
  message?: { chat: { id: number; type: string }; from?: { id: number }; text?: string };
  callback_query?: { id: string; from: { id: number }; data?: string; message?: { message_id: number; chat: { id: number; type: string } } };
};

async function call(method: string, body: Record<string, unknown> | FormData) {
  const json = !(body instanceof FormData);
  const r = await fetch(`${API}/bot${token()}/${method}`, {
    method: "POST", signal: AbortSignal.timeout(20_000), ...(json ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { body }),
  }).then((x) => x.json() as Promise<{ ok: boolean; description?: string }>, () => ({ ok: false, description: "no answer" })); // the real error could hold the token
  if (!r.ok && !/not modified/.test(r.description ?? "")) console.error(`Telegram ${method}: ${r.description}`);
  return r.ok || /not modified/.test(r.description ?? "");
}

/* ── Writing ── */
const safe = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const b = (s: string | number) => `<b>${safe(String(s))}</b>`;
const go = (text: string, data: string): Button => ({ text, callback_data: data });
/** Opens the mini app at one page. Telegram only accepts https addresses. */
function app(text: string, page = ""): Button[] {
  const site = process.env.RENDER_EXTERNAL_URL ?? process.env.SITE_URL ?? "";
  return site.startsWith("https://") ? [{ text, web_app: { url: `${site.replace(/\/$/, "")}/admin${page && `?go=${page}`}` } }] : [];
}
const MENU = go("☰ Menu", "menu");
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const DOT: Record<Status, string> = { pending: "🟡", ordered: "🔵", arrived: "🟣", delivered: "🟢", cancelled: "⚪" };

/* ── Pages ── */
async function menu(person: number): Promise<View> {
  const [need, stock, alerts] = await Promise.all([todoCounts(), stockAlerts(), alertsOn(person)]);
  return {
    text: `${b(SHOP.name)}\n\nTap a button, or just type a customer's name, a phone number, an order number or an item.`,
    rows: [
      [go("📊 Today", "r:today"), go("📈 Reports", "r:month")],
      [go("📦 Orders", "orders"), go(`💰 To collect (${need.due})`, "o:due:0")],
      [go(`🏷 Stock${stock.low + stock.out ? ` (${stock.low + stock.out} need you)` : ""}`, "stock"), go("🧾 Expenses", "e:month")],
      [go("📄 Excel files", "files"), go(alerts ? "🔔 New orders: on" : "🔕 New orders: off", alerts ? "alerts:off" : "alerts:on")],
      app("Open the admin"),
    ],
  };
}

const PERIODS = { today: 0, week: 1, month: 2, last: 3, year: 4 } as const;
type PeriodKey = keyof typeof PERIODS;
const isPeriod = (v: string): v is PeriodKey => Object.hasOwn(PERIODS, v);
const period = (key: PeriodKey) => ranges()[PERIODS[key]];
const spell = (from: string, to: string) => (from === to ? showDay(from) : `${showDay(from)} to ${showDay(to)}`);
const choices = (kind: "r" | "e", on: PeriodKey): Button[][] => {
  const all = (Object.keys(PERIODS) as PeriodKey[]).map((k) => go(`${k === on ? "• " : ""}${period(k)[0]}`, `${kind}:${k}`));
  return [all.slice(0, 3), all.slice(3)];
};

async function reportPage(key: PeriodKey): Promise<View> {
  const [label, from, to] = period(key), [wasFrom, wasTo] = before(from, to);
  const [{ total: t, top }, { total: was }, counts, latest, spent] = await Promise.all([report(from, to, "month"), report(wasFrom, wasTo, "month"), todoCounts(), key === "today" ? listOrders(undefined, "", 200) : null, key === "today" ? listExpenses(from, to) : []]);
  const fresh = latest?.filter((o) => dayOf(new Date(o.created_at)) === from), shown = fresh?.slice(0, SIZE) ?? [];
  const change = (now: number, old: number) => (old > 0 && now !== old ? ` (${now > old ? "▲" : "▼"} ${Math.round(Math.abs(now / old - 1) * 100)}%)` : "");
  const lines = [
    `${b(label)}\n${spell(from, to)}`, "",
    `Sales: ${b(br(t.sales))}${change(t.sales, was.sales)}`,
    `Profit: ${b(br(profit(t)))}${change(profit(t), profit(was))}`,
    `Delivered: ${b(many(t.orders, "order"))}, ${many(t.pieces, "piece")}`,
    ...(fresh ? [`New orders: ${b(fresh.length)}`] : []),
    `Customers paid: ${b(br(t.received))}`, `Tax paid: ${b(br(taxPaid(t)))}`, `Other expenses: ${b(br(t.expenses))}`,
    ...(top.length && key !== "today" ? ["", b("Best sellers"), ...top.slice(0, 5).map((x, i) => `${i + 1}. ${safe(cut(x.name, 60))}: ${x.pieces}`)] : []),
    ...(t.missing ? ["", `⚠️ ${many(t.missing, "delivered order has", "delivered orders have")} no Shein cost yet, so the real profit is lower.`] : []),
    ...(shown.length ? ["", b("New orders today"), ...shown.map(orderLine), ...(fresh!.length > shown.length ? [`and ${fresh!.length - shown.length} more`] : [])] : []),
    ...(spent.length ? ["", b("Spent today"), ...spent.slice(0, SIZE).map(expenseLine), ...(spent.length > SIZE ? [`and ${spent.length - SIZE} more`] : [])] : []),
    "", `To collect from customers now: ${b(br(counts.owed))}`, `▲ ▼ compare with ${spell(wasFrom, wasTo)}.`,
  ];
  return { text: lines.join("\n"), rows: [...orderButtons(shown), ...choices("r", key), [go("📄 Send as Excel", `x:report:${key}`)], [MENU]] };
}

const expenseLine = (e: { day: string; note: string; amount: number }) => `${showDay(e.day)}: ${safe(cut(e.note, 60))}, ${br(e.amount)}`;
const LONG = 15;
async function expensesPage(key: PeriodKey, page = 0): Promise<View> {
  const [label, from, to] = period(key), all = await listExpenses(from, to), sum = new Map<ExpenseKind, number>();
  for (const e of all) sum.set(e.kind, (sum.get(e.kind) ?? 0) + e.amount);
  const lines = [`${b(`Expenses, ${label.toLowerCase()}`)}\n${spell(from, to)}`, ""];
  if (!all.length) lines.push("No expenses in these dates.");
  else lines.push(`Total: ${b(br(all.reduce((a, e) => a + e.amount, 0)))}`, ...[...sum].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${EXPENSE_KINDS[k]}: ${br(n)}`), "", b(`Newest first${all.length > LONG ? `, page ${page + 1} of ${Math.ceil(all.length / LONG)}` : ""}`), ...all.slice(page * LONG, (page + 1) * LONG).map(expenseLine));
  const turn = [...(page ? [go("‹ Newer", `e:${key}:${page - 1}`)] : []), ...(all.length > (page + 1) * LONG ? [go("Older ›", `e:${key}:${page + 1}`)] : [])];
  return { text: lines.join("\n"), rows: [turn, ...choices("e", key), [go("📄 Send as Excel", `x:expenses:${key}`)], app("Add an expense", "expenses"), [MENU]] };
}

/** The buttons under the newest orders, to see only some of them. */
async function orderFilters(): Promise<Button[][]> {
  const [counts, need] = await Promise.all([countOrders(), todoCounts()]);
  const by = STATUSES.map((s) => go(`${DOT[s]} ${LABEL[s]} (${counts[s]})`, `o:${s}:0`));
  return [by.slice(0, 2), by.slice(2, 4), by.slice(4),
    [go(`💰 Not fully paid (${need.due})`, "o:due:0")], [go(`❓ Shein cost missing (${need.costs})`, "o:costs:0")], ...(need.refund ? [[go(`↩️ Money to give back (${need.refund})`, "o:refund:0")]] : []),
    app("Add a new order", "orders/new")];
}

const SIZE = 8;
const TODO_NAMES: Record<Todo, string> = { due: "Not fully paid", costs: "Shein cost missing", refund: "Money to give back" };
const orderLine = (o: Order) => `${DOT[o.status]} ${b(o.id)} ${safe(cut(o.name, 40))}, ${br(o.total)}${o.status !== "cancelled" && o.total > o.paid ? `, owes ${b(br(o.total - o.paid))}` : ""}${o.status === "cancelled" && o.paid > 0 ? `, give back ${b(br(o.paid))}` : ""}`;
/** The same with the day and what was ordered, for the lists. */
const orderEntry = (o: Order) => `${orderLine(o)}\n${showDay(dayOf(new Date(o.created_at)))}: ${safe(cut(o.lines.map((l) => `${l.n} x ${l.name}`).join(", "), 90))}`;
/** A button for each order, two in a row. */
function orderButtons(orders: Order[]) {
  const rows: Button[][] = [];
  orders.forEach((o, i) => { const open = go(`${o.id} ${cut(o.name, 16)}`, `v:${o.id}`); if (i % 2) rows.at(-1)!.push(open); else rows.push([open]); });
  return rows;
}
async function ordersPage(show: Status | Todo | undefined, page: number): Promise<View> {
  const [found, filters] = await Promise.all([listOrders(show, "", (page + 1) * SIZE + 1), show ? [] : orderFilters()]);
  const owed = show === "due" && !page ? (await todoCounts()).owed : 0;
  const orders = found.slice(page * SIZE, (page + 1) * SIZE), key = show ?? "all";
  const title = !show ? "Orders, newest first" : isTodo(show) ? TODO_NAMES[show] : `${LABEL[show]} orders`;
  const turn = [...(page ? [go("‹ Newer", `o:${key}:${page - 1}`)] : []), ...(found.length > (page + 1) * SIZE ? [go("Older ›", `o:${key}:${page + 1}`)] : [])];
  return {
    text: [b(title), ...(owed ? [`To collect: ${b(br(owed))}`] : []), "", ...(orders.length ? [orders.map(orderEntry).join("\n\n"), "", "Tap an order below to open it."] : ["Nothing here."])].join("\n"),
    rows: [...orderButtons(orders), turn, ...filters, [...(show || page ? [go("‹ Orders", "orders")] : []), MENU]],
  };
}

async function orderPage(id: number, title = ""): Promise<View> {
  const o = await getOrder(id);
  if (!o) return { text: `There is no order ${id}.`, rows: [[MENU]] };
  const s = sums(o), off = o.status === "cancelled", next = NEXT[o.status], payments = await listPayments(id);
  const shown = o.lines.slice(0, 15);
  const lines = [
    ...(title ? [title, ""] : []),
    `${b(`Order ${o.id}`)}  ${DOT[o.status]} ${LABEL[o.status]}`, `${showDay(dayOf(new Date(o.created_at)))}${o.source === "website" ? ", from the website" : ""}`, "",
    b(o.name), safe(o.phone), ...(o.address ? [safe(o.address)] : []), "",
    ...shown.map((l) => `${l.n} x ${safe(cut([l.name, l.color, l.size].filter(Boolean).join(", "), 120))}: ${br(l.n * l.price)}`), ...(o.lines.length > shown.length ? [`and ${o.lines.length - shown.length} more`] : []),
    ...(o.discount ? [`Discount: ${br(-o.discount)}`] : []), ...(o.delivery_fee ? [`Delivery: ${br(o.delivery_fee)}`] : []), "",
    `Total: ${b(br(o.total))}`, `Paid: ${br(o.paid)}${payments.length ? ` (${[...new Set(payments.map((p) => p.method))].map(safe).join(", ")})` : ""}`,
    off ? `To give back: ${b(br(o.paid))}` : `Left to pay: ${b(br(o.total - o.paid))}`, ...(off ? [] : [`Profit: ${s.missing ? "Shein cost not filled in" : b(br(s.profit))}`]),
    ...(o.note ? ["", `📝 ${safe(cut(o.note, 300))}`] : []),
  ];
  return {
    text: lines.join("\n"),
    rows: [...(next ? [[go(`✅ ${next[1]}`, `s:${o.id}:${o.status}`)]] : []), [go("🧾 Receipt to forward", `rc:${o.id}`)], app("Open in the admin", `orders/${o.id}`), [go("‹ Orders", "orders"), MENU]],
  };
}

/** What the customer may see: no costs, profit or notes. */
export function receiptText(o: Order) {
  return [SHOP.name, `Order ${o.id}, ${showDay(dayOf(new Date(o.created_at)))}`, `Status: ${LABEL[o.status]}`, "",
    ...o.lines.map((l) => `${l.n} x ${[l.name, l.color, l.size].filter(Boolean).join(", ")}: ${br(l.n * l.price)}`), "",
    ...(o.discount ? [`Discount: ${br(-o.discount)}`] : []), ...(o.delivery_fee ? [`Delivery: ${br(o.delivery_fee)}`] : []), `Total: ${br(o.total)}`, `Paid: ${br(o.paid)}`,
    ...(o.status === "cancelled" ? [] : [`Left to pay: ${br(o.total - o.paid)}`]), ...(SHOP.phone ? ["", `Call us: ${SHOP.phone}`] : [])].join("\n");
}

const itemLine = (i: Item) => `${i.qty <= 0 ? "🔴" : i.qty <= i.low_at ? "🟠" : "🟢"} ${b(cut(i.name, 60))}: ${i.qty <= 0 ? "sold out" : `${many(i.qty, "piece")} (${safe(cut(i.sizes.filter((s) => s.qty > 0).map((s) => `${s.size} ${s.qty}`).join(", "), 80))})`}, ${br(i.price)}`;
const itemButtons = (items: Item[]) => items.map((i) => [go(cut(i.name, 40), `i:${i.id}`)]);
async function stockPage(show: string, page: number): Promise<View> {
  const all = await listItems(), low = all.filter((i) => i.qty > 0 && i.qty <= i.low_at), out = all.filter((i) => i.qty <= 0);
  const list = show === "low" ? low : show === "out" ? out : all, part = list !== all, key = part ? show : "all", items = list.slice(page * SIZE, (page + 1) * SIZE);
  const turn = [...(page ? [go("‹ Back", `stock:${key}:${page - 1}`)] : []), ...(list.length > (page + 1) * SIZE ? [go("More ›", `stock:${key}:${page + 1}`)] : [])];
  const worth = part || page ? [] : [`${b(many(all.reduce((a, i) => a + i.qty, 0), "piece"))} of ${many(all.length, "item")}`, `They cost you ${b(br(all.reduce((a, i) => a + i.value, 0)))}`, `They sell for ${b(br(all.reduce((a, i) => a + i.qty * i.price, 0)))}`];
  return {
    text: [b(show === "low" ? "Running low" : show === "out" ? "Sold out" : "Stock"), ...worth, "", ...(items.length ? [...items.map(itemLine), "", "Tap an item below to open it."] : ["Nothing here."])].join("\n"),
    rows: [...itemButtons(items), turn, ...(part ? [] : [[go(`🟠 Running low (${low.length})`, "stock:low:0"), go(`🔴 Sold out (${out.length})`, "stock:out:0")], app("Add an item", "inventory/new")]), [...(part || page ? [go("‹ Stock", "stock")] : []), MENU]],
  };
}
async function itemPage(id: number): Promise<View> {
  const i = await getItem(id);
  if (!i) return { text: "That item no longer exists.", rows: [[MENU]] };
  const each = i.unit_cost + i.unit_shipping + i.unit_tax;
  return {
    text: [b(i.name), ...(i.category ? [safe(i.category)] : []), "", `In stock: ${b(i.qty)}`, ...i.sizes.map((s) => `${safe(s.size)}: ${s.qty}`), "", `Selling price: ${b(br(i.price))}`,
      `Cost, with shipping and tax: ${each ? br(each) : "not known"}`, ...(each ? [`Profit on one: ${b(br(i.price - each))}`] : []), `Sold so far: ${i.sold} for ${br(i.sold_for)}`, i.visible ? "Customers can see it." : "Hidden from customers."].join("\n"),
    rows: [app("Open in the admin", `inventory/${i.id}`), [go("‹ Stock", "stock"), MENU]],
  };
}

async function searchPage(words: string): Promise<View> {
  const text = words.trim().slice(0, 80);
  if (/^#?\d{1,7}$/.test(text)) { const o = await getOrder(Number(text.replace("#", ""))); if (o) return orderPage(o.id); }
  const [orders, items] = await Promise.all([listOrders(undefined, text, SIZE + 1), listItems(text)]);
  if (orders.length === 1 && !items.length) return orderPage(orders[0].id);
  if (!orders.length && items.length === 1) return itemPage(items[0].id);
  if (!orders.length && !items.length) return { text: `Nothing found for “${safe(text)}”.\n\nTry a customer's name, a phone number, an order number or an item.`, rows: [[MENU]] };
  const o = orders.slice(0, SIZE), i = items.slice(0, 5);
  return {
    text: [`Found for “${safe(text)}”`, ...(o.length ? ["", b("Orders"), ...o.map(orderLine)] : []), ...(orders.length > SIZE ? ["There are more. Type more of the name."] : []), ...(i.length ? ["", b("Items"), ...i.map(itemLine)] : [])].join("\n"),
    rows: [...orderButtons(o), ...itemButtons(i), [MENU]],
  };
}

const files = (): View => ({ text: `${b("Excel files")}\n\nChoose one and it is sent to this chat.`, rows: [[go("Orders", "x:orders:month"), go("Inventory", "x:inventory:month")], [go("This month's report", "x:report:month"), go("This month's expenses", "x:expenses:month")], [go("This year's report", "x:report:year"), go("This year's expenses", "x:expenses:year")], [MENU]] });

/* ── Answering ── */
const send = (chat: number, v: View) => call("sendMessage", { chat_id: chat, text: v.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: v.rows.filter((r) => r.length) } });
const COMMANDS: Record<string, (person: number) => Promise<View> | View> = {
  start: menu, menu, help: menu, today: () => reportPage("today"), report: () => reportPage("month"), orders: () => ordersPage(undefined, 0), unpaid: () => ordersPage("due", 0), stock: () => stockPage("", 0), expenses: () => expensesPage("month"), excel: files,
};
const stranger = (): View => ({ text: `This bot is only for the owner of ${safe(SHOP.name)}.\n\nIf that is you, open the admin. Type the admin password, or tap “Connect my account” if it asks. Then come back and press /start.`, rows: [app("Open the admin")] });

/** The page for a button, or null when the button has its own answer. */
async function press(data: string, person: number, chat: number): Promise<{ view?: View; note?: string }> {
  const [what, a = "", n = ""] = data.split(":"), id = /^\d{1,9}$/.test(a) ? Number(a) : 0, page = /^\d{1,4}$/.test(n) ? Number(n) : 0;
  if (what === "menu") return { view: await menu(person) };
  if (what === "orders") return { view: await ordersPage(undefined, 0) };
  if (what === "files") return { view: files() };
  if (what === "r" && isPeriod(a)) return { view: await reportPage(a) };
  if (what === "e" && isPeriod(a)) return { view: await expensesPage(a, page) };
  if (what === "o") return { view: await ordersPage(isTodo(a) ? a : STATUSES.find((s) => s === a), page) };
  if (what === "stock") return { view: await stockPage(a, page) };
  if (what === "i" && id) return { view: await itemPage(id) };
  if (what === "v" && id) return { view: await orderPage(id) };
  if (what === "alerts") { await setAlerts(person, a === "on"); return { view: await menu(person), note: a === "on" ? "You will get a message for every new website order." : "No more messages for new orders." }; }
  if (what === "s" && id) {
    // The button says which status it was made for, so an old message cannot move an order twice.
    const o = await getOrder(id), next = o && NEXT[o.status];
    if (!o || !next || o.status !== n) return { view: await orderPage(id), note: "This order had already changed. Here it is now." };
    await updateStatus(id, next[0]);
    return { view: await orderPage(id), note: `Order ${id}: ${LABEL[next[0]]}` };
  }
  if (what === "rc" && id) {
    const o = await getOrder(id);
    if (!o) return { note: "That order no longer exists." };
    await call("sendMessage", { chat_id: chat, text: cut(receiptText(o), 4000) });
    return { note: "Forward this message to the customer." };
  }
  if (what === "x" && isPeriod(n)) {
    const [, from, to] = period(n), file = await exportFile(a, from, to);
    if (!file) return {};
    const form = new FormData();
    form.set("chat_id", String(chat));
    form.set("document", new Blob([file.body], { type: "text/csv" }), file.name);
    return { note: (await call("sendDocument", form)) ? "" : "The file could not be sent. Try again." };
  }
  return { view: await menu(person) };
}

const seen = new Set<number>(); // Telegram sends a message again when the first answer was slow
export async function answer(update: Update & { update_id?: number }) {
  const tap = update.callback_query, message = update.message, chat = tap?.message?.chat ?? message?.chat, person = tap?.from.id ?? message?.from?.id;
  if (!chat || chat.type !== "private" || !person) return;
  if (update.update_id !== undefined) {
    if (seen.has(update.update_id)) return;
    seen.add(update.update_id);
    if (seen.size > 500) seen.delete(seen.values().next().value!);
  }
  let note = "";
  try {
    const known = await isRemembered(person);
    if (!known) await send(chat.id, stranger());
    else if (tap) {
      const r = await press(tap.data ?? "", person, chat.id);
      note = r.note ?? "";
      const v = r.view;
      if (v && !(await call("editMessageText", { chat_id: chat.id, message_id: tap.message!.message_id, text: v.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: v.rows.filter((x) => x.length) } }))) await send(chat.id, v); // too old to change
    } else {
      const text = message?.text?.trim() ?? "", command = /^\/([a-z]+)(?:@\w+)?(?:\s|$)/i.exec(text)?.[1].toLowerCase();
      await send(chat.id, command ? await (COMMANDS[command] ?? menu)(person) : text ? await searchPage(text) : await menu(person));
    }
  } catch (e) {
    if (e instanceof UserError) note = e.message;
    else { console.error("The bot could not answer", e); note = "That did not work. Please try again in a moment."; }
    if (!tap) await call("sendMessage", { chat_id: chat.id, text: note });
  }
  if (tap) await call("answerCallbackQuery", { callback_query_id: tap.id, text: cut(note, 190) });
}

/** Tells everyone who can open the admin about a new website order. */
export async function tellNewOrder(id: number) {
  if (!telegramReady()) return;
  const people = (await rememberedPeople()).filter((p) => p.alerts);
  if (!people.length) return;
  const view = await orderPage(id, `🛍 ${b("New order from the website")}`);
  await Promise.all(people.map((p) => send(p.id, view)));
}
