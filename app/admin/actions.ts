"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isAdmin, signIn, signOut, stamp, startSession } from "@/lib/auth";
import { connectChannel, forgetChannel, postItem, setChannelLang } from "@/lib/channel";
import { UserError } from "@/lib/db";
import { addItem, archiveItem, correctStock, editItem, receiveStock, undoMove } from "@/lib/inventory";
import { addPayment, createShopOrder, deletePayment, editGoods, fillFromStock, saveCosts, saveCustomer, updateStatus } from "@/lib/orders";
import { addExpense, deleteExpense, editExpense } from "@/lib/reports";
import { showItem, showSamples } from "@/lib/shop";
import { getLang, getWords } from "@/lib/lang";
import { STATUSES } from "@/lib/status";
import { forget, isRemembered, readPerson, remember } from "@/lib/telegram";
import type { Key } from "@/lib/words";
import type { Result } from "./client";

export async function login(_: string | null, form: FormData) {
  const person = readPerson(form.get("telegram"));
  const error = await signIn(String(form.get("password") ?? ""), person ?? undefined);
  if (error) return (await getWords()).say(error);
  if (person) await remember(person, await getLang());
  redirect("/admin");
}

/** Opens the admin for a Telegram account that gave the password before. */
export async function telegramLogin(data: string): Promise<{ ok: boolean; name?: string }> {
  const person = readPerson(data);
  if (!person || !(await isRemembered(person.id))) return { ok: false, name: person?.name };
  await startSession(person);
  return { ok: true };
}

/** For someone already signed in when the app opened: does the bot know this account? "old" = Telegram's note is too old to use. */
export async function telegramState(data: string): Promise<{ state: "known" | "new" | "old"; name?: string }> {
  if (!(await isAdmin())) return { state: "known" }; // the sign-in form deals with it
  const person = readPerson(data);
  if (person) return { state: (await isRemembered(person.id)) ? "known" : "new", name: person.name };
  const before = readPerson(data, Infinity);
  return { state: before && (await isRemembered(before.id)) ? "known" : "old" };
}
/** Only ever from a tap on a button that shows the name. A link made by someone else could carry their account. */
export async function connectTelegram(data: string): Promise<boolean> {
  const person = readPerson(data);
  if (!person || !(await isAdmin())) return false;
  await remember(person, await getLang());
  await startSession(person); // so removing the account signs this phone out too
  return true;
}

export async function logout(form: FormData) {
  const person = readPerson(form.get("telegram"), Infinity);
  if (person && (await isAdmin())) await forget(person.id); // or Telegram would sign straight back in
  await signOut();
  redirect("/admin");
}

/** Every change goes through here: checks the sign-in, saves, and turns problems into a message. */
async function change(work: () => Promise<unknown>, ok: Key | "" = "Saved."): Promise<Result> {
  if (!(await isAdmin())) redirect("/admin");
  const { t, say } = await getWords();
  try {
    await work();
  } catch (e) {
    if (e instanceof z.ZodError) return { error: say(e.issues[0].message) };
    if (e instanceof UserError) return { error: say(e.text, e.vars) };
    console.error("Admin change failed", e);
    return { error: t("That was not saved. Please try again in a moment.") };
  }
  revalidatePath("/admin", "layout");
  return { ok: ok && t(ok) };
}
const Id = z.coerce.number().int().positive().max(2 ** 31 - 1);
const id = (form: FormData, name = "id") => Id.parse(form.get(name));
/** The form's fields. Lists of rows arrive as JSON text. */
function fields(form: FormData, list?: string): Record<string, unknown> {
  const all: Record<string, unknown> = Object.fromEntries(form);
  if (list) try { all[list] = JSON.parse(String(all[list])); } catch { throw new UserError("Something in the list is not right. Reload the page and try again."); }
  return all;
}

export async function newOrder(form: FormData) {
  let made = 0;
  const result = await change(async () => { made = await createShopOrder(fields(form, "lines")); });
  if (result?.error) return result;
  redirect(`/admin/orders/${made}`);
}
export const setStatus = async (form: FormData) => change(() => updateStatus(id(form), z.enum(STATUSES).parse(form.get("status"))), "");
export const forgetPerson = async (form: FormData) => change(() => forget(z.coerce.number().int().positive().parse(form.get("person"))), "Removed.");

/** Telegram saves files without the sign-in cookie, so it gets a link that works for 10 minutes. */
export async function downloadLink(address: string): Promise<string | null> {
  if (!(await isAdmin()) || !/^\/admin\/export\/[a-z]+(\?from=[\d-]+&to=[\d-]+)?$/.test(address)) return null;
  const link = `${address}${address.includes("?") ? "&" : "?"}lang=${await getLang()}&until=${Date.now() + 600_000}`;
  return `${link}&stamp=${stamp(link)}`;
}

export const setGoods = async (form: FormData) => change(() => editGoods(id(form), fields(form, "lines")));
export const setCosts = async (form: FormData) => change(() => saveCosts(id(form), fields(form)));
export const setCustomer = async (form: FormData) => change(() => saveCustomer(id(form), fields(form)));
export const pay = async (form: FormData) => change(() => addPayment(id(form), fields(form)));
export const removePayment = async (form: FormData) => change(() => deletePayment(id(form), id(form, "payment")), "");
export const takeFromStock = async (form: FormData) => change(() => fillFromStock(id(form), z.coerce.number().int().min(0).parse(form.get("line")), z.coerce.number("Choose a stock item.").int().positive("Choose a stock item.").parse(form.get("sizeId"))), "");

export async function newItem(form: FormData) {
  let made = 0;
  const result = await change(async () => { made = await addItem(fields(form, "sizes")); });
  if (result?.error) return result;
  // The item is saved by now, so a problem with the channel is shown on its page instead.
  const posted = form.get("channel") !== "yes" || !(await change(() => postItem(made)))?.error;
  redirect(`/admin/inventory/${made}${posted ? "" : "?notposted=1"}`);
}
export const postToChannel = async (form: FormData) => change(() => postItem(id(form)), "Posted to your channel.");
export const addChannel = async (form: FormData) => change(async () => connectChannel(form.get("channel"), await getLang()), "Connected.");
export const channelLang = async (form: FormData) => change(() => setChannelLang(form.get("lang")));
export const removeChannel = async () => change(forgetChannel, "");
export const setItem = async (form: FormData) => change(() => editItem(id(form), fields(form)));
export const addStock = async (form: FormData) => change(() => receiveStock(id(form), fields(form, "sizes")), "Stock added.");
export const setCount = async (form: FormData) => change(() => correctStock(fields(form)), "Stock corrected.");
export const removeMove = async (form: FormData) => change(() => undoMove(id(form)), "");
export const setVisible = async (form: FormData) => change(() => showItem(id(form), form.get("visible") === "yes"), "");
export const setSamples = async (form: FormData) => change(() => showSamples(form.get("visible") === "yes"), "");
export const setArchived = async (form: FormData) => change(() => archiveItem(id(form), form.get("archived") === "yes"), "");

export const newExpense = async (form: FormData) => change(() => addExpense(fields(form)));
export const setExpense = async (form: FormData) => change(() => editExpense(id(form), fields(form)));
export const removeExpense = async (form: FormData) => change(() => deleteExpense(id(form)), "");
