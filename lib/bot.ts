import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac } from "node:crypto";
import { same } from "./auth";
import { forgetChannel, getChannel, mayPost, saveChannel, type Member } from "./channel";
import { UserError } from "./db";
import { before, dayOf, ranges } from "./dates";
import { exportFile } from "./export";
import { wordsIn } from "./lang";
import { getItem, listItems, stockAlerts, type Item } from "./inventory";
import { countOrders, getOrder, isTodo, listOrders, listPayments, sums, todoCounts, updateStatus, type Order, type Todo } from "./orders";
import { SHOP } from "./products";
import { listExpenses, profit, report, taxPaid } from "./reports";
import { EXPENSE_KINDS, LABEL, NEXT, STATUSES, type ExpenseKind, type Status } from "./status";
import { alertsOn, chosenLang, isRemembered, rememberedPeople, setAlerts, setPersonLang } from "./telegram";
import { call, cut, safe, siteUrl, telegramReady, token } from "./telegram-api";
import type { Words } from "./datewords";
import { isLang, LANGS, type Key, type Lang, type Vars } from "./words";

// The bot's chat. Only Telegram accounts that gave the admin password in the mini app get any data.

/** Telegram sends this with every message, so nobody else can talk to the bot's address. scripts/telegram.mjs makes the same one. */
const secret = () => createHmac("sha256", token()).update("webhook").digest("hex");
export const fromTelegram = (given: string | null) => telegramReady() && !!given && same(Buffer.from(secret()), Buffer.from(given));

type Button = { text: string; callback_data: string } | { text: string; web_app: { url: string } };
type View = { text: string; rows: Button[][] };
type Update = {
  my_chat_member?: { chat: { id: number; type: string; title?: string; username?: string }; from: { id: number; language_code?: string }; new_chat_member: Member };
  message?: { chat: { id: number; type: string }; from?: { id: number; language_code?: string }; text?: string };
  callback_query?: { id: string; from: { id: number; language_code?: string }; data?: string; message?: { message_id: number; chat: { id: number; type: string } } };
};

/* ── Writing ── */
// Everything for one person is written inside speak(), in that person's language.
const speaking = new AsyncLocalStorage<Words>(), w = () => speaking.getStore() ?? wordsIn("en");
const speak = <T>(lang: Lang, work: () => T) => speaking.run(wordsIn(lang), work);
const t = (text: Key, vars?: Vars) => w().t(text, vars), say = (text: string, vars?: Vars) => w().say(text, vars), br = (n: number) => w().br(n), showDay = (day: string) => w().day(day), spell = (from: string, to: string) => w().span(from, to);
const b = (s: string | number) => `<b>${safe(String(s))}</b>`;
const go = (text: string, data: string): Button => ({ text, callback_data: data });
/** Opens the mini app at one page. Telegram only accepts https addresses. */
function app(text: string, page = ""): Button[] {
  const site = siteUrl();
  return site ? [{ text, web_app: { url: `${site}/admin${page && `?go=${page}`}` } }] : [];
}
const MENU = () => go(`☰ ${t("Menu")}`, "menu");
const many = (n: number, what: "order" | "piece" | "item") => t(`{n} ${what}${n === 1 ? "" : "s"}`, { n });
const DOT: Record<Status, string> = { pending: "🟡", ordered: "🔵", arrived: "🟣", delivered: "🟢", cancelled: "⚪" };

/* ── Pages ── */
async function menu(person: number): Promise<View> {
  const [need, stock, alerts] = await Promise.all([todoCounts(), stockAlerts(), alertsOn(person)]);
  return {
    text: `${b(SHOP.name)}\n\n${t("Tap a button, or just type a customer's name, a phone number, an order number or an item.")}`,
    rows: [
      [go(`📊 ${t("Today")}`, "r:today"), go(`📈 ${t("Reports")}`, "r:month")],
      [go(`📦 ${t("Orders")}`, "orders"), go(`💰 ${t("To collect ({n})", { n: need.due })}`, "o:due:0")],
      [go(`🏷 ${stock.low + stock.out ? t("Stock ({n} need you)", { n: stock.low + stock.out }) : t("Stock")}`, "stock"), go(`🧾 ${t("Expenses")}`, "e:month")],
      [go(`📄 ${t("Excel files")}`, "files"), go(alerts ? `🔔 ${t("New orders: on")}` : `🔕 ${t("New orders: off")}`, alerts ? "alerts:off" : "alerts:on")],
      [w().lang === "am" ? go("🌐 English", "lang:en") : go("🌐 አማርኛ", "lang:am")],
      app(t("Open the admin")),
    ],
  };
}

const PERIODS = { today: 0, week: 1, month: 2, last: 3, year: 4 } as const;
type PeriodKey = keyof typeof PERIODS;
const isPeriod = (v: string): v is PeriodKey => Object.hasOwn(PERIODS, v);
const period = (key: PeriodKey) => ranges(w().lang)[PERIODS[key]];
const choices = (kind: "r" | "e", on: PeriodKey): Button[][] => {
  const all = (Object.keys(PERIODS) as PeriodKey[]).map((k) => go(`${k === on ? "• " : ""}${t(period(k)[0])}`, `${kind}:${k}`));
  return [all.slice(0, 3), all.slice(3)];
};

async function reportPage(key: PeriodKey): Promise<View> {
  const [label, from, to] = period(key), [wasFrom, wasTo] = before(from, to, w().lang);
  const [{ total: s, top }, { total: was }, counts, latest, spent] = await Promise.all([report(from, to, "month", w().lang), report(wasFrom, wasTo, "month", w().lang), todoCounts(), key === "today" ? listOrders(undefined, "", 200) : null, key === "today" ? listExpenses(from, to) : []]);
  const fresh = latest?.filter((o) => dayOf(new Date(o.created_at)) === from), shown = fresh?.slice(0, SIZE) ?? [];
  const change = (now: number, old: number) => (old > 0 && now !== old ? ` (${now > old ? "▲" : "▼"} ${Math.round(Math.abs(now / old - 1) * 100)}%)` : "");
  const lines = [
    `${b(t(label))}\n${spell(from, to)}`, "",
    `${t("Sales: {x}", { x: b(br(s.sales)) })}${change(s.sales, was.sales)}`,
    `${t("Profit: {x}", { x: b(br(profit(s))) })}${change(profit(s), profit(was))}`,
    t("Delivered: {orders}, {pieces}", { orders: b(many(s.orders, "order")), pieces: many(s.pieces, "piece") }),
    ...(fresh ? [t("New orders: {x}", { x: b(fresh.length) })] : []),
    t("Customers paid: {x}", { x: b(br(s.received)) }), t("Tax paid: {x}", { x: b(br(taxPaid(s))) }), t("Other expenses: {x}", { x: b(br(s.expenses)) }),
    ...(top.length && key !== "today" ? ["", b(t("Best sellers")), ...top.slice(0, 5).map((x, i) => `${i + 1}. ${safe(cut(x.name, 60))}: ${x.pieces}`)] : []),
    ...(s.missing ? ["", `⚠️ ${t(s.missing === 1 ? "{n} delivered order has no Shein cost yet, so the real profit is lower." : "{n} delivered orders have no Shein cost yet, so the real profit is lower.", { n: s.missing })}`] : []),
    ...(shown.length ? ["", b(t("New orders today")), ...shown.map(orderLine), ...(fresh!.length > shown.length ? [t("and {n} more", { n: fresh!.length - shown.length })] : [])] : []),
    ...(spent.length ? ["", b(t("Spent today")), ...spent.slice(0, SIZE).map(expenseLine), ...(spent.length > SIZE ? [t("and {n} more", { n: spent.length - SIZE })] : [])] : []),
    "", t("To collect from customers now: {x}", { x: b(br(counts.owed)) }), t("▲ ▼ compare with {dates}.", { dates: spell(wasFrom, wasTo) }),
  ];
  return { text: lines.join("\n"), rows: [...orderButtons(shown), ...choices("r", key), [go(`📄 ${t("Send as Excel")}`, `x:report:${key}`)], [MENU()]] };
}

const expenseLine = (e: { day: string; note: string; amount: number }) => `${showDay(e.day)}: ${safe(cut(e.note, 60))}, ${br(e.amount)}`;
const LONG = 15;
async function expensesPage(key: PeriodKey, page = 0): Promise<View> {
  const [label, from, to] = period(key), all = await listExpenses(from, to), sum = new Map<ExpenseKind, number>();
  for (const e of all) sum.set(e.kind, (sum.get(e.kind) ?? 0) + e.amount);
  const lines = [`${b(t("Expenses: {period}", { period: t(label) }))}\n${spell(from, to)}`, ""];
  if (!all.length) lines.push(t("No expenses in these dates."));
  else lines.push(t("Total: {x}", { x: b(br(all.reduce((a, e) => a + e.amount, 0))) }), ...[...sum].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${t(EXPENSE_KINDS[k])}: ${br(n)}`), "", b(all.length > LONG ? t("Newest first, page {n} of {all}", { n: page + 1, all: Math.ceil(all.length / LONG) }) : t("Newest first")), ...all.slice(page * LONG, (page + 1) * LONG).map(expenseLine));
  const turn = [...(page ? [go(`‹ ${t("Newer")}`, `e:${key}:${page - 1}`)] : []), ...(all.length > (page + 1) * LONG ? [go(`${t("Older")} ›`, `e:${key}:${page + 1}`)] : [])];
  return { text: lines.join("\n"), rows: [turn, ...choices("e", key), [go(`📄 ${t("Send as Excel")}`, `x:expenses:${key}`)], app(t("Add an expense"), "expenses"), [MENU()]] };
}

/** The buttons under the newest orders, to see only some of them. */
async function orderFilters(): Promise<Button[][]> {
  const [counts, need] = await Promise.all([countOrders(), todoCounts()]);
  const by = STATUSES.map((s) => go(`${DOT[s]} ${t(LABEL[s])} (${counts[s]})`, `o:${s}:0`));
  return [by.slice(0, 2), by.slice(2, 4), by.slice(4),
    [go(`💰 ${t("Not fully paid")} (${need.due})`, "o:due:0")], [go(`❓ ${t("Shein cost missing")} (${need.costs})`, "o:costs:0")], ...(need.refund ? [[go(`↩️ ${t("Money to give back")} (${need.refund})`, "o:refund:0")]] : []),
    app(t("Add a new order"), "orders/new")];
}

const SIZE = 8;
const TODO_NAMES = { due: "Not fully paid", costs: "Shein cost missing", refund: "Money to give back" } as const satisfies Record<Todo, string>;
const orderLine = (o: Order) => `${DOT[o.status]} ${b(o.id)} ${safe(cut(o.name, 40))}, ${br(o.total)}${o.status !== "cancelled" && o.total > o.paid ? `, ${t("owes {x}", { x: b(br(o.total - o.paid)) })}` : ""}${o.status === "cancelled" && o.paid > 0 ? `, ${t("give back {x}", { x: b(br(o.paid)) })}` : ""}`;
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
  const title = !show ? t("Orders, newest first") : isTodo(show) ? t(TODO_NAMES[show]) : t("{status} orders", { status: t(LABEL[show]) });
  const turn = [...(page ? [go(`‹ ${t("Newer")}`, `o:${key}:${page - 1}`)] : []), ...(found.length > (page + 1) * SIZE ? [go(`${t("Older")} ›`, `o:${key}:${page + 1}`)] : [])];
  return {
    text: [b(title), ...(owed ? [t("To collect: {x}", { x: b(br(owed)) })] : []), "", ...(orders.length ? [orders.map(orderEntry).join("\n\n"), "", t("Tap an order below to open it.")] : [t("Nothing here.")])].join("\n"),
    rows: [...orderButtons(orders), turn, ...filters, [...(show || page ? [go(`‹ ${t("Orders")}`, "orders")] : []), MENU()]],
  };
}

async function orderPage(id: number, title = ""): Promise<View> {
  const o = await getOrder(id);
  if (!o) return { text: t("There is no order {n}.", { n: id }), rows: [[MENU()]] };
  const s = sums(o), off = o.status === "cancelled", next = NEXT[o.status], payments = await listPayments(id);
  const shown = o.lines.slice(0, 15);
  const lines = [
    ...(title ? [title, ""] : []),
    `${b(t("Order {n}", { n: o.id }))}  ${DOT[o.status]} ${t(LABEL[o.status])}`, `${showDay(dayOf(new Date(o.created_at)))}${o.source === "website" ? `, ${t("from the website")}` : ""}`, "",
    b(o.name), safe(o.phone), ...(o.address ? [safe(o.address)] : []), "",
    ...shown.map((l) => `${l.n} x ${safe(cut([l.name, l.color && say(l.color), l.size].filter(Boolean).join(", "), 120))}: ${br(l.n * l.price)}`), ...(o.lines.length > shown.length ? [t("and {n} more", { n: o.lines.length - shown.length })] : []),
    ...(o.discount ? [t("Discount: {x}", { x: br(-o.discount) })] : []), ...(o.delivery_fee ? [t("Delivery: {x}", { x: br(o.delivery_fee) })] : []), "",
    t("Total: {x}", { x: b(br(o.total)) }), `${t("Paid: {x}", { x: br(o.paid) })}${payments.length ? ` (${[...new Set(payments.map((p) => p.method))].map((m) => safe(say(m))).join(", ")})` : ""}`,
    off ? t("To give back: {x}", { x: b(br(o.paid)) }) : t("Left to pay: {x}", { x: b(br(o.total - o.paid)) }), ...(off ? [] : [t("Profit: {x}", { x: s.missing ? t("Shein cost not filled in") : b(br(s.profit)) })]),
    ...(o.note ? ["", `📝 ${safe(cut(o.note, 300))}`] : []),
  ];
  return {
    text: lines.join("\n"),
    rows: [...(next ? [[go(`✅ ${t(next[1])}`, `s:${o.id}:${o.status}`)]] : []), [go(`🧾 ${t("Receipt to forward")}`, `rc:${o.id}`)], app(t("Open in the admin"), `orders/${o.id}`), [go(`‹ ${t("Orders")}`, "orders"), MENU()]],
  };
}

/** What the customer may see: no costs, profit or notes. */
export function receiptText(o: Order) {
  return [SHOP.name, `${t("Order {n}", { n: o.id })}, ${w().dated(o.created_at)}`, t("Status: {status}", { status: t(LABEL[o.status]) }), "",
    ...o.lines.map((l) => `${l.n} x ${[l.name, l.color && say(l.color), l.size].filter(Boolean).join(", ")}: ${br(l.n * l.price)}`), "",
    ...(o.discount ? [t("Discount: {x}", { x: br(-o.discount) })] : []), ...(o.delivery_fee ? [t("Delivery: {x}", { x: br(o.delivery_fee) })] : []), t("Total: {x}", { x: br(o.total) }), t("Paid: {x}", { x: br(o.paid) }),
    ...(o.status === "cancelled" ? [] : [t("Left to pay: {x}", { x: br(o.total - o.paid) })]), ...(SHOP.phone ? ["", t("Call us: {phone}", { phone: SHOP.phone })] : [])].join("\n");
}

const itemLine = (i: Item) => `${i.qty <= 0 ? "🔴" : i.qty <= i.low_at ? "🟠" : "🟢"} ${b(cut(i.name, 60))}: ${i.qty <= 0 ? t("sold out") : `${many(i.qty, "piece")} (${safe(cut(i.sizes.filter((s) => s.qty > 0).map((s) => `${s.size} ${s.qty}`).join(", "), 80))})`}, ${br(i.price)}`;
const itemButtons = (items: Item[]) => items.map((i) => [go(cut(i.name, 40), `i:${i.id}`)]);
async function stockPage(show: string, page: number): Promise<View> {
  const all = await listItems(), low = all.filter((i) => i.qty > 0 && i.qty <= i.low_at), out = all.filter((i) => i.qty <= 0);
  const list = show === "low" ? low : show === "out" ? out : all, part = list !== all, key = part ? show : "all", items = list.slice(page * SIZE, (page + 1) * SIZE);
  const turn = [...(page ? [go(`‹ ${t("Back")}`, `stock:${key}:${page - 1}`)] : []), ...(list.length > (page + 1) * SIZE ? [go(`${t("More")} ›`, `stock:${key}:${page + 1}`)] : [])];
  const worth = part || page ? [] : [t("{pieces} of {items}", { pieces: b(many(all.reduce((a, i) => a + i.qty, 0), "piece")), items: many(all.length, "item") }), t("They cost you {x}", { x: b(br(all.reduce((a, i) => a + i.value, 0))) }), t("They sell for {x}", { x: b(br(all.reduce((a, i) => a + i.qty * i.price, 0))) })];
  return {
    text: [b(t(show === "low" ? "Running low" : show === "out" ? "Sold out" : "Stock")), ...worth, "", ...(items.length ? [...items.map(itemLine), "", t("Tap an item below to open it.")] : [t("Nothing here.")])].join("\n"),
    rows: [...itemButtons(items), turn, ...(part ? [] : [[go(`🟠 ${t("Running low")} (${low.length})`, "stock:low:0"), go(`🔴 ${t("Sold out")} (${out.length})`, "stock:out:0")], app(t("Add an item"), "inventory/new")]), [...(part || page ? [go(`‹ ${t("Stock")}`, "stock")] : []), MENU()]],
  };
}
async function itemPage(id: number): Promise<View> {
  const i = await getItem(id);
  if (!i) return { text: t("That item no longer exists."), rows: [[MENU()]] };
  const each = i.unit_cost + i.unit_shipping + i.unit_tax;
  return {
    text: [b(i.name), ...(i.category ? [safe(i.category)] : []), "", t("In stock: {x}", { x: b(i.qty) }), ...i.sizes.map((s) => `${safe(s.size)}: ${s.qty}`), "", t("Selling price: {x}", { x: b(br(i.price)) }),
      t("Cost, with shipping and tax: {x}", { x: each ? br(each) : t("not known") }), ...(each ? [t("Profit on one: {x}", { x: b(br(i.price - each)) })] : []), t("Sold so far: {n} for {x}", { n: i.sold, x: br(i.sold_for) }), i.visible ? t("Customers can see it.") : t("Hidden from customers.")].join("\n"),
    rows: [app(t("Open in the admin"), `inventory/${i.id}`), [go(`‹ ${t("Stock")}`, "stock"), MENU()]],
  };
}

async function searchPage(words: string): Promise<View> {
  const text = words.trim().slice(0, 80);
  if (/^#?\d{1,7}$/.test(text)) { const o = await getOrder(Number(text.replace("#", ""))); if (o) return orderPage(o.id); }
  const [orders, items] = await Promise.all([listOrders(undefined, text, SIZE + 1), listItems(text)]);
  if (orders.length === 1 && !items.length) return orderPage(orders[0].id);
  if (!orders.length && items.length === 1) return itemPage(items[0].id);
  if (!orders.length && !items.length) return { text: `${t("Nothing found for “{text}”.", { text: safe(text) })}\n\n${t("Try a customer's name, a phone number, an order number or an item.")}`, rows: [[MENU()]] };
  const o = orders.slice(0, SIZE), i = items.slice(0, 5);
  return {
    text: [t("Found for “{text}”", { text: safe(text) }), ...(o.length ? ["", b(t("Orders")), ...o.map(orderLine)] : []), ...(orders.length > SIZE ? [t("There are more. Type more of the name.")] : []), ...(i.length ? ["", b(t("Items")), ...i.map(itemLine)] : [])].join("\n"),
    rows: [...orderButtons(o), ...itemButtons(i), [MENU()]],
  };
}

const files = (): View => ({ text: `${b(t("Excel files"))}\n\n${t("Choose one and it is sent to this chat.")}`, rows: [[go(t("Orders"), "x:orders:month"), go(t("Inventory"), "x:inventory:month")], [go(t("This month's report"), "x:report:month"), go(t("This month's expenses"), "x:expenses:month")], [go(t("This year's report"), "x:report:year"), go(t("This year's expenses"), "x:expenses:year")], [MENU()]] });

/* ── Language ── */
const languagePage = (): View => ({ text: t("Choose your language. The admin inside Telegram changes too."), rows: [(Object.keys(LANGS) as Lang[]).map((l) => go(`${l === w().lang ? "• " : ""}${LANGS[l]}`, `lang:${l}`)), [MENU()]] });
/** The list behind the chat's menu key and the app button, in this person's language. */
export const showCommands = (person: number, lang: Lang) => speak(lang, () => Promise.all([
  call("setMyCommands", { scope: { type: "chat", chat_id: person }, commands: Object.entries(LISTED).map(([command, text]) => ({ command, description: t(text) })) }),
  ...app(t("Open admin")).map((button) => call("setChatMenuButton", { chat_id: person, menu_button: { type: "web_app", ...button } })),
]));
// scripts/telegram.mjs sets the same list in English for everyone.
const LISTED = {
  menu: "Everything in one place", today: "Today's sales and profit", orders: "Newest orders", unpaid: "Who still has to pay", stock: "Stock, low and sold out",
  report: "Sales and profit by week, month or year", expenses: "What was spent", excel: "Get an Excel file", language: "Language",
} as const satisfies Record<string, Key>;

/* ── Answering ── */
const send = (chat: number, v: View) => call("sendMessage", { chat_id: chat, text: v.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: v.rows.filter((r) => r.length) } });
const COMMANDS: Record<string, (person: number) => Promise<View> | View> = {
  start: menu, menu, help: menu, today: () => reportPage("today"), report: () => reportPage("month"), orders: () => ordersPage(undefined, 0), unpaid: () => ordersPage("due", 0), stock: () => stockPage("", 0), expenses: () => expensesPage("month"), excel: files, language: languagePage,
};
const stranger = (): View => ({ text: `${t("This bot is only for the owner of {shop}.", { shop: safe(SHOP.name) })}\n\n${t("If that is you, open the admin. Type the admin password, or tap “Connect my account” if it asks. Then come back and press /start.")}`, rows: [app(t("Open the admin"))] });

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
  if (what === "alerts") { await setAlerts(person, a === "on"); return { view: await menu(person), note: a === "on" ? t("You will get a message for every new website order.") : t("No more messages for new orders.") }; }
  if (what === "lang" && isLang(a)) {
    await setPersonLang(person, a);
    await showCommands(person, a);
    return speak(a, async () => ({ view: await menu(person) }));
  }
  if (what === "s" && id) {
    // The button says which status it was made for, so an old message cannot move an order twice.
    const o = await getOrder(id), next = o && NEXT[o.status];
    if (!o || !next || o.status !== n) return { view: await orderPage(id), note: t("This order had already changed. Here it is now.") };
    await updateStatus(id, next[0]);
    return { view: await orderPage(id), note: t("Order {n}: {status}", { n: id, status: t(LABEL[next[0]]) }) };
  }
  if (what === "rc" && id) {
    const o = await getOrder(id);
    if (!o) return { note: t("That order no longer exists.") };
    await call("sendMessage", { chat_id: chat, text: cut(receiptText(o), 4000) });
    return { note: t("Forward this message to the customer.") };
  }
  if (what === "x" && isPeriod(n)) {
    const [, from, to] = period(n), file = await exportFile(a, from, to, w());
    if (!file) return {};
    const form = new FormData();
    form.set("chat_id", String(chat));
    form.set("document", new Blob([file.body], { type: "text/csv" }), file.name);
    return { note: (await call("sendDocument", form)) ? "" : t("The file could not be sent. Try again.") };
  }
  return { view: await menu(person) };
}

const seen = new Set<number>(); // Telegram sends a message again when the first answer was slow
/** The bot was made an admin of a channel, or taken out of one. Only someone who can open the admin can connect a channel this way. */
async function channelChanged({ chat, from, new_chat_member: bot }: NonNullable<Update["my_chat_member"]>) {
  if (chat.type !== "channel") return;
  const channel = await getChannel(), lang = (await chosenLang(from.id)) ?? "en";
  const tell = (text: Key) => speak(lang, () => send(from.id, { text: t(text, { name: safe(chat.title ?? "") }), rows: [[MENU()]] }));
  if (channel?.id === chat.id) {
    if (mayPost(bot)) return;
    await forgetChannel();
    if (await isRemembered(from.id)) await tell("The channel {name} is disconnected. New items are not posted there any more.");
  } else if (!channel && mayPost(bot) && (await isRemembered(from.id))) {
    await saveChannel(chat, lang);
    await tell("The channel {name} is connected. New items are posted there when you add them.");
  }
}
export async function answer(update: Update & { update_id?: number }) {
  if (update.my_chat_member) return channelChanged(update.my_chat_member);
  const tap = update.callback_query, message = update.message, chat = tap?.message?.chat ?? message?.chat, person = tap?.from.id ?? message?.from?.id;
  if (!chat || chat.type !== "private" || !person) return;
  if (update.update_id !== undefined) {
    if (seen.has(update.update_id)) return;
    seen.add(update.update_id);
    if (seen.size > 500) seen.delete(seen.values().next().value!);
  }
  // The language they chose, or else the one their Telegram is in.
  const spoken = (tap?.from ?? message?.from)?.language_code, lang = (await chosenLang(person).catch(() => undefined)) ?? (spoken?.startsWith("am") ? "am" : "en");
  await speak(lang, () => reply(tap, message, chat, person));
}
async function reply(tap: Update["callback_query"], message: Update["message"], chat: { id: number }, person: number) {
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
    if (e instanceof UserError) note = say(e.text, e.vars);
    else { console.error("The bot could not answer", e); note = t("That did not work. Please try again in a moment."); }
    if (!tap) await call("sendMessage", { chat_id: chat.id, text: note });
  }
  if (tap) await call("answerCallbackQuery", { callback_query_id: tap.id, text: cut(note, 190) });
}

/** Tells everyone who can open the admin about a new website order. */
export async function tellNewOrder(id: number) {
  if (!telegramReady()) return;
  const people = (await rememberedPeople()).filter((p) => p.alerts);
  if (!people.length) return;
  await Promise.all(people.map((p) => speak(p.lang, async () => send(p.id, await orderPage(id, `🛍 ${b(t("New order from the website"))}`)))));
}
