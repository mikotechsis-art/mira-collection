"use client";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type ChangeEvent, type ClipboardEvent, type FormEvent, type ReactNode } from "react";
import type { StockChoice } from "@/lib/inventory";
import type { Customer, OrderLine } from "@/lib/orders";
import { PAY_METHODS } from "@/lib/status";
import { connectTelegram, login, logout, telegramLogin, telegramState } from "./actions";
import css from "./admin.module.css";
import { askFirst, buzz, telegramData, webApp } from "./telegram/webapp";
import { useAdminWords } from "./words";

export function LoginForm() {
  const [error, action, busy] = useActionState(login, null), router = useRouter(), { t } = useAdminWords();
  const [telegram, setTelegram] = useState<{ data: string; checking: boolean; name?: string }>();
  useEffect(() => {
    const data = telegramData();
    if (!data) return;
    setTelegram({ data, checking: true });
    telegramLogin(data).then((r) => { if (r.ok) router.refresh(); else setTelegram({ data, checking: false, name: r.name }); }, () => setTelegram({ data, checking: false }));
  }, [router]);
  if (telegram?.checking) return <p role="status">{t("Opening...")}</p>;
  return (
    <form action={action}>
      {telegram && <p>{telegram.name ? t("Hello {name}. Enter the admin password once. After that, this Telegram account opens the admin by itself.", { name: telegram.name }) : t("Telegram could not confirm your account, so use the password. To try again, close this and open it from the bot.")}</p>}
      <input type="hidden" name="telegram" value={telegram?.data ?? ""} />
      <label>{t("Password")}<input name="password" type="password" autoComplete="current-password" required autoFocus /></label>
      <button className="btn" disabled={busy}>{t("Sign in")}</button>
      <p role="alert" className="error">{error}</p>
    </form>
  );
}

/** Someone who was already signed in never sees the sign-in form, so the bot would not know them. This asks. */
export function ConnectBot() {
  const [now, setNow] = useState<{ state: "new" | "old" | "done" | "failed"; name?: string }>(), [busy, start] = useTransition(), { t, rich } = useAdminWords();
  useEffect(() => {
    const data = telegramData();
    if (data) telegramState(data).then((r) => { if (r.state !== "known") setNow({ state: r.state, name: r.name }); }, () => {});
  }, []);
  if (!now) return null;
  const connect = () => start(async () => {
    const ok = await connectTelegram(telegramData()).catch(() => false);
    buzz(ok ? "success" : "error");
    setNow({ state: ok ? "done" : "failed" });
  });
  return (
    <div className={css.warn} role="status">
      {now.state === "new" && <><p>{rich("The bot does not know your Telegram account yet. Is {name} you? Then connect it, and the bot will answer you in the chat.", { name: <b>{now.name}</b> })}</p><button type="button" className="btn" disabled={busy} onClick={connect}>{t("Connect my account")}</button></>}
      {now.state === "done" && <p>{t("Connected. Go back to the chat and send /orders.")}</p>}
      {now.state === "old" && <p>{t("The bot does not know your Telegram account yet. Close this app completely, then open it again from the bot.")}</p>}
      {now.state === "failed" && <p>{t("That did not work. Close this app completely, then open it again from the bot.")}</p>}
    </div>
  );
}

export function LogoutForm() {
  const { t } = useAdminWords();
  return <form action={(form) => { form.set("telegram", telegramData()); return logout(form); }}><button>{t("Sign out")}</button></form>;
}

/** Looks for new orders every 20 seconds while the page is open. */
export function Refresher() {
  const router = useRouter();
  useEffect(() => {
    const look = () => { if (!document.hidden) router.refresh(); };
    const t = setInterval(look, 20_000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [router]);
  return null;
}

export type Result = { error?: string; ok?: string } | undefined;

/** A form that keeps what was typed when saving fails. fresh = empty it again after saving.
    ask = a question before saving, or one for each button value that needs it. */
export function ActionForm({ action, children, className, ask, fresh }: { action: (form: FormData) => Promise<Result>; children: ReactNode; className?: string; ask?: string | Record<string, string>; fresh?: boolean }) {
  const [busy, start] = useTransition(), [result, setResult] = useState<Result>(), [round, setRound] = useState(0), { t } = useAdminWords();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const button = (e.nativeEvent as SubmitEvent).submitter, question = typeof ask === "string" ? ask : ask?.[button?.getAttribute("value") ?? ""];
    if (busy) return;
    const data = new FormData(e.currentTarget, button);
    setResult(undefined);
    start(async () => {
      if (question && !(await askFirst(question))) return;
      try {
        const r = await action(data);
        setResult(r);
        buzz(r?.error ? "error" : "success");
        if (fresh && !r?.error) setRound((n) => n + 1);
      } catch (error) {
        unstable_rethrow(error); // lets a redirect through
        setResult({ error: t("No connection. Check your internet and try again.") });
      }
    });
  }
  return (
    <form className={className} onSubmit={submit} onInput={() => { if (result) setResult(undefined); }} aria-busy={busy}>
      <div key={round} className={css.contents}>{children}</div>
      <p role="alert" className={`error ${css.message}`}>{result?.error}</p>
      <p role="status" className={css.message}>{result?.ok}</p>
    </form>
  );
}

/** A pasted address: the picture itself when it is one, or else what to do. */
async function fromShein(text: string, t: ReturnType<typeof useAdminWords>["t"]) {
  const url = URL.parse(text.startsWith("//") ? `https:${text}` : text);
  if (!url) throw new Error(t("Paste a picture, or the address of a Shein picture."));
  if (url.hostname !== "img.ltwebstatic.com") {
    throw new Error(/(^|\.)shein\./.test(url.hostname)
      ? t("This is the product page, and Shein does not let other sites read it. On that page, right-click the picture, choose Copy image, and paste it here.")
      : t("Only Shein picture addresses work here. You can also copy the picture itself and paste it."));
  }
  const r = await fetch(`/admin/shein-photo?url=${encodeURIComponent(url.href)}`).catch(() => null);
  if (!r?.ok) throw new Error(t("Shein did not send that picture. Copy the picture itself and paste it here."));
  return r.blob();
}

/** A photo from a file, a pasted picture, or a Shein picture address.
    Phone photos are several MB, so they are made smaller here before they are sent. */
export function PhotoInput({ current, name = "photo", label, size = 1000 }: { current?: number | null; name?: string; label: string; size?: number }) {
  const [preview, setPreview] = useState(current ? `/admin/photo/${current}` : ""), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false), { t } = useAdminWords();
  const input = useRef<HTMLInputElement>(null), turn = useRef(0);
  async function use(get: () => Promise<Blob>, unreadable: string) {
    const mine = ++turn.current, field = input.current!;
    setProblem(""); setBusy(true);
    field.setCustomValidity(t("The photo is still being prepared. Try again in a second."));
    let said = "";
    try {
      const blob = await get(), image = await createImageBitmap(blob).catch(() => { throw new Error(unreadable); });
      const k = Math.min(1, size / Math.max(image.width, image.height));
      const cv = Object.assign(document.createElement("canvas"), { width: Math.round(image.width * k), height: Math.round(image.height * k) }), c = cv.getContext("2d")!;
      c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(image, 0, 0, cv.width, cv.height);
      const small = await new Promise<Blob | null>((done) => cv.toBlob(done, "image/jpeg", .82));
      if (!small) throw new Error(unreadable);
      if (mine !== turn.current) return; // a newer photo was chosen meanwhile
      const files = new DataTransfer();
      files.items.add(new File([small], "photo.jpg", { type: "image/jpeg" }));
      field.files = files.files;
      setPreview(cv.toDataURL("image/jpeg", .7));
    } catch (e) { said = e instanceof Error ? e.message : unreadable; }
    if (mine !== turn.current) return;
    field.setCustomValidity(""); setBusy(false); setProblem(said);
    return !said;
  }
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const field = e.currentTarget, file = field.files?.[0];
    if (file && (await use(async () => file, t("This photo cannot be opened. Try a JPG or PNG."))) === false) field.value = "";
  }
  const address = (text: string) => { if (text.trim()) use(() => fromShein(text.trim(), t), t("That picture cannot be opened.")); };
  function paste(e: ClipboardEvent<HTMLInputElement>) {
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
    if (!file) return address(e.clipboardData.getData("text"));
    e.preventDefault();
    e.currentTarget.value = "";
    use(async () => file, t("That picture cannot be opened."));
  }
  return (
    <div className={css.photo} aria-busy={busy}>
      <span>{label}</span>
      {preview ? <img src={preview} alt="" /> : <i>{t("No photo yet")}</i>}
      <div>
        <input ref={input} type="file" name={name} accept="image/*" aria-label={label} onChange={pick} />
        <input type="text" aria-label={t("{label}: paste a picture", { label })} placeholder={t("Or paste a picture here")} autoComplete="off" onPaste={paste}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); address(e.currentTarget.value); } }} />
      </div>
      <small role="status">{busy && t("Getting the photo...")}</small>
      <small role="alert" className="error">{problem}</small>
    </div>
  );
}

/** Size and how many pieces came in. Rows left at 0 are ignored. */
export function SizeRows({ sizes }: { sizes: string[] }) {
  const [rows, setRows] = useState(() => sizes.map((size) => ({ size, qty: "" }))), { t } = useAdminWords();
  const set = (i: number, part: Partial<(typeof rows)[number]>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...part } : r)));
  return (
    <fieldset className={css.wide}>
      <legend>{t("Pieces by size")}</legend>
      <input type="hidden" name="sizes" value={JSON.stringify(rows.filter((r) => Number(r.qty) || r.qty.trim()))} />
      <div className={css.sizes}>
        {rows.map((r, i) => (
          <div key={i}>
            <input aria-label={t("Size {n}", { n: i + 1 })} placeholder={t("Size")} value={r.size} maxLength={20} onChange={(e) => set(i, { size: e.target.value })} />
            <input aria-label={t("Pieces of size {size}", { size: r.size || i + 1 })} placeholder="0" type="number" min={0} step={1} inputMode="numeric" value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} />
          </div>
        ))}
        <button type="button" className={css.soft} onClick={() => setRows([...rows, { size: "", qty: "" }])}>{t("Add a size")}</button>
      </div>
      <p className="note">{t("Write any size you need, such as 38 or One size.")}</p>
    </fieldset>
  );
}

/** Phone, name and address. A known phone number fills in the rest. */
export function CustomerFields({ known }: { known: Customer[] }) {
  const [c, setC] = useState({ phone: "", name: "", address: "" }), { t } = useAdminWords();
  const digits = (p: string) => p.replace(/\D/g, "").slice(-9), find = (p: string) => (digits(p).length === 9 ? known.find((k) => digits(k.phone) === digits(p)) : undefined);
  const match = find(c.phone), set = (part: Partial<typeof c>) => setC((old) => ({ ...old, ...part }));
  function phone(value: string) {
    const was = find(c.phone), now = find(value);
    // Only fills in what is empty or came from another known customer.
    const fill = (field: "name" | "address") => (now && (!c[field] || c[field] === was?.[field]) ? now[field] : c[field]);
    setC({ phone: value, name: fill("name"), address: fill("address") });
  }
  return (
    <>
      <label>{t("Phone number")}<input name="phone" type="tel" list="customers" required maxLength={30} autoComplete="off" value={c.phone} onChange={(e) => phone(e.target.value)} />
        {match && <small role="status">{t(match.orders === 1 ? "Returning customer, {n} order before" : "Returning customer, {n} orders before", { n: match.orders })}</small>}</label>
      <datalist id="customers">{known.map((k) => <option key={k.phone} value={k.phone}>{k.name}</option>)}</datalist>
      <label>{t("Name")}<input name="name" required minLength={2} maxLength={80} autoComplete="off" value={c.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>{t("Address (optional)")}<input name="address" maxLength={300} autoComplete="off" value={c.address} onChange={(e) => set({ address: e.target.value })} /></label>
    </>
  );
}

export function PrintButton() {
  const { t } = useAdminWords();
  return <button type="button" className="btn" onClick={() => { const app = webApp(); if (app) app.openLink(location.href); else print(); }}><span className={css.web}>{t("Print or save as PDF")}</span><span className={css.tg}>{t("Open in browser to print")}</span></button>;
}
export function CopyButton({ text }: { text: string }) {
  const [said, setSaid] = useState(""), { t } = useAdminWords();
  return (
    <>
      <button type="button" className={css.soft} onClick={() => navigator.clipboard.writeText(text).then(() => setSaid(t("Copied. Paste it in Telegram or SMS.")), () => setSaid(t("It could not be copied on this device.")))}>{t("Copy as a message")}</button>
      <span role="status">{said}</span>
    </>
  );
}

type Draft = { key: number; from?: number; photo?: number; color?: string; sizeId: string; name: string; size: string; link: string; n: string; price: string };
const draft = (key: number): Draft => ({ key, sizeId: "", name: "", size: "", link: "", n: "1", price: "" });

type Saved = { lines: OrderLine[]; discount: number; delivery_fee: number; paid: number };
/** The items of an order, with the running total and what is left to pay. saved = the order being changed. */
export function OrderItems({ stock, saved }: { stock: StockChoice[]; saved?: Saved }) {
  const [rows, setRows] = useState<Draft[]>(() => saved?.lines.map((l, i) => ({ key: i, from: i, photo: l.photo, color: l.color, sizeId: String(l.sizeId ?? ""), name: l.name, size: l.size ?? "", link: l.link ?? "", n: String(l.n), price: String(l.price) })) ?? [draft(0)]);
  const next = useRef(rows.length), [prepaid, setPrepaid] = useState(""), { t, say, money } = useAdminWords();
  const [discount, setDiscount] = useState(String(saved?.discount || "")), [delivery, setDelivery] = useState(String(saved?.delivery_fee || ""));
  const set = (key: number, part: Partial<Draft>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const total = rows.reduce((a, r) => a + (Number(r.n) || 0) * (Number(r.price) || 0), 0) - (Number(discount) || 0) + (Number(delivery) || 0);
  return (
    <>
      <fieldset className={css.wide}>
        <legend>{t("Items")}</legend>
        <input type="hidden" name="lines" value={JSON.stringify(rows.map(({ key, color: _, photo: __, sizeId, ...r }) => (sizeId ? { from: r.from, sizeId: Number(sizeId), n: r.n, price: r.price } : { ...r, file: `photo-${key}` })))} />
        {rows.map((r, i) => (
          <div key={r.key} className={css.item} role="group" aria-label={t("Item {n}", { n: i + 1 })}>
            <label className={css.grow}>{t("Where it comes from")}
              <select value={r.sizeId} onChange={(e) => { const s = stock.find((x) => x.sizeId === Number(e.target.value)); set(r.key, { sizeId: e.target.value, ...(s && { price: String(s.price) }) }); }}>
                <option value="">{t("Order it from Shein")}</option>
                {stock.length > 0 && <optgroup label={t("In my inventory")}>{stock.map((s) => <option key={s.sizeId} value={s.sizeId}>{t("{item} ({n} left)", { item: `${s.name}, ${s.size}`, n: s.qty })}</option>)}</optgroup>}
              </select>
            </label>
            {!r.sizeId && <label className={css.grow}>{t("Item name")}{r.color && ` (${say(r.color)})`}<input required minLength={2} maxLength={120} value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} /></label>}
            {!r.sizeId && <label>{t("Size")}<input maxLength={20} value={r.size} onChange={(e) => set(r.key, { size: e.target.value })} /></label>}
            <label>{t("Pieces")}<input required type="number" min={1} step={1} inputMode="numeric" value={r.n} onChange={(e) => set(r.key, { n: e.target.value })} /></label>
            <label>{t("Selling price each")}<input required type="number" min={0} step={1} inputMode="numeric" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} /></label>
            {!r.sizeId && <label className={css.grow}>{t("Shein link (optional)")}<input type="url" placeholder="https://" value={r.link} onChange={(e) => set(r.key, { link: e.target.value })} /></label>}
            {!r.sizeId && <div className={`${css.grow} ${css.small}`}><PhotoInput name={`photo-${r.key}`} current={r.photo} label={t("Photo (optional)")} size={800} /></div>}
            {rows.length > 1 && <button type="button" className={css.text} onClick={() => setRows(rows.filter((x) => x !== r))}>{t("Remove item {n}", { n: i + 1 })}</button>}
          </div>
        ))}
        <button type="button" className={css.soft} onClick={() => setRows([...rows, draft(next.current++)])}>{t("Add another item")}</button>
      </fieldset>
      <fieldset className={css.wide}>
        <legend>{saved ? t("Discount and delivery") : t("Payment")}</legend>
        <div className={css.fields}>
          <label>{t("Discount (Br)")}<input name="discount" type="number" min={0} step={1} inputMode="numeric" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
          <label>{t("Delivery fee (Br)")}<input name="delivery_fee" type="number" min={0} step={1} inputMode="numeric" placeholder="0" value={delivery} onChange={(e) => setDelivery(e.target.value)} /></label>
          {!saved && <><label>{t("Paid in advance (Br)")}<input name="prepaid" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" value={prepaid} onChange={(e) => setPrepaid(e.target.value)} /></label>
          <label>{t("Paid with")}<select name="method">{PAY_METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></label></>}
        </div>
        <p className={css.sum}><span>{t("Total")} <b>{money(total)}</b></span><span>{t("Left to pay")} <b>{money(total - (saved?.paid ?? (Number(prepaid) || 0)))}</b></span></p>
      </fieldset>
    </>
  );
}
