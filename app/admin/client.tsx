"use client";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import type { StockChoice } from "@/lib/inventory";
import type { Customer, OrderLine } from "@/lib/orders";
import { money } from "@/lib/products";
import { PAY_METHODS } from "@/lib/status";
import { login } from "./actions";
import css from "./admin.module.css";

export function LoginForm() {
  const [error, action, busy] = useActionState(login, null);
  return (
    <form action={action}>
      <label>Password<input name="password" type="password" autoComplete="current-password" required autoFocus /></label>
      <button className="btn" disabled={busy}>Sign in</button>
      <p role="alert" className="error">{error}</p>
    </form>
  );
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
  const [busy, start] = useTransition(), [result, setResult] = useState<Result>(), [round, setRound] = useState(0);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const button = (e.nativeEvent as SubmitEvent).submitter, question = typeof ask === "string" ? ask : ask?.[button?.getAttribute("value") ?? ""];
    if (busy || (question && !confirm(question))) return;
    const data = new FormData(e.currentTarget, button);
    setResult(undefined);
    start(async () => {
      try {
        const r = await action(data);
        setResult(r);
        if (fresh && !r?.error) setRound((n) => n + 1);
      } catch (error) {
        unstable_rethrow(error); // lets a redirect through
        setResult({ error: "No connection. Check your internet and try again." });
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

/** Phone photos are several MB, so they are made smaller here before they are sent. */
export function PhotoInput({ current }: { current?: number | null }) {
  const [preview, setPreview] = useState(current ? `/admin/photo/${current}` : ""), [problem, setProblem] = useState("");
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget, file = input.files?.[0];
    setProblem("");
    if (!file) return;
    input.setCustomValidity("The photo is still being prepared. Try again in a second.");
    try {
      const image = await createImageBitmap(file), k = Math.min(1, 1000 / Math.max(image.width, image.height));
      const cv = Object.assign(document.createElement("canvas"), { width: Math.round(image.width * k), height: Math.round(image.height * k) }), c = cv.getContext("2d")!;
      c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(image, 0, 0, cv.width, cv.height);
      const small = await new Promise<Blob | null>((done) => cv.toBlob(done, "image/jpeg", .82));
      if (!small) throw new Error("No picture");
      const files = new DataTransfer();
      files.items.add(new File([small], "photo.jpg", { type: "image/jpeg" }));
      input.files = files.files;
      setPreview(cv.toDataURL("image/jpeg", .7));
    } catch {
      input.value = "";
      setProblem("This photo cannot be opened. Try a JPG or PNG.");
    }
    input.setCustomValidity("");
  }
  return (
    <label className={css.photo}>
      <span>Photo</span>
      {preview ? <img src={preview} alt="" /> : <i>No photo yet</i>}
      <input type="file" name="photo" accept="image/*" onChange={pick} />
      <small role="alert" className="error">{problem}</small>
    </label>
  );
}

/** Size and how many pieces came in. Rows left at 0 are ignored. */
export function SizeRows({ sizes }: { sizes: string[] }) {
  const [rows, setRows] = useState(() => sizes.map((size) => ({ size, qty: "" })));
  const set = (i: number, part: Partial<(typeof rows)[number]>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...part } : r)));
  return (
    <fieldset className={css.wide}>
      <legend>Pieces by size</legend>
      <input type="hidden" name="sizes" value={JSON.stringify(rows.filter((r) => Number(r.qty) || r.qty.trim()))} />
      <div className={css.sizes}>
        {rows.map((r, i) => (
          <div key={i}>
            <input aria-label={`Size ${i + 1}`} placeholder="Size" value={r.size} maxLength={20} onChange={(e) => set(i, { size: e.target.value })} />
            <input aria-label={`Pieces of size ${r.size || i + 1}`} placeholder="0" type="number" min={0} step={1} inputMode="numeric" value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} />
          </div>
        ))}
        <button type="button" className={css.soft} onClick={() => setRows([...rows, { size: "", qty: "" }])}>Add a size</button>
      </div>
      <p className="note">Write any size you need, such as 38 or One size.</p>
    </fieldset>
  );
}

/** Phone, name and address. A known phone number fills in the rest. */
export function CustomerFields({ known }: { known: Customer[] }) {
  const [c, setC] = useState({ phone: "", name: "", address: "" });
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
      <label>Phone number<input name="phone" type="tel" list="customers" required maxLength={30} autoComplete="off" value={c.phone} onChange={(e) => phone(e.target.value)} />
        {match && <small role="status">Returning customer, {match.orders} {match.orders === 1 ? "order" : "orders"} before</small>}</label>
      <datalist id="customers">{known.map((k) => <option key={k.phone} value={k.phone}>{k.name}</option>)}</datalist>
      <label>Name<input name="name" required minLength={2} maxLength={80} autoComplete="off" value={c.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>Address (optional)<input name="address" maxLength={300} autoComplete="off" value={c.address} onChange={(e) => set({ address: e.target.value })} /></label>
    </>
  );
}

export function PrintButton() {
  return <button type="button" className="btn" onClick={() => print()}>Print or save as PDF</button>;
}
export function CopyButton({ text }: { text: string }) {
  const [said, setSaid] = useState("");
  return (
    <>
      <button type="button" className={css.soft} onClick={() => navigator.clipboard.writeText(text).then(() => setSaid("Copied. Paste it in Telegram or SMS."), () => setSaid("It could not be copied on this device."))}>Copy as a message</button>
      <span role="status">{said}</span>
    </>
  );
}

type Draft = { key: number; from?: number; color?: string; sizeId: string; name: string; size: string; link: string; n: string; price: string };
const draft = (key: number): Draft => ({ key, sizeId: "", name: "", size: "", link: "", n: "1", price: "" });

type Saved = { lines: OrderLine[]; discount: number; delivery_fee: number; paid: number };
/** The items of an order, with the running total and what is left to pay. saved = the order being changed. */
export function OrderItems({ stock, saved }: { stock: StockChoice[]; saved?: Saved }) {
  const [rows, setRows] = useState<Draft[]>(() => saved?.lines.map((l, i) => ({ key: i, from: i, color: l.color, sizeId: String(l.sizeId ?? ""), name: l.name, size: l.size ?? "", link: l.link ?? "", n: String(l.n), price: String(l.price) })) ?? [draft(0)]);
  const next = useRef(rows.length), [prepaid, setPrepaid] = useState("");
  const [discount, setDiscount] = useState(String(saved?.discount || "")), [delivery, setDelivery] = useState(String(saved?.delivery_fee || ""));
  const set = (key: number, part: Partial<Draft>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const total = rows.reduce((a, r) => a + (Number(r.n) || 0) * (Number(r.price) || 0), 0) - (Number(discount) || 0) + (Number(delivery) || 0);
  return (
    <>
      <fieldset className={css.wide}>
        <legend>Items</legend>
        <input type="hidden" name="lines" value={JSON.stringify(rows.map(({ key: _, color: __, sizeId, ...r }) => (sizeId ? { from: r.from, sizeId: Number(sizeId), n: r.n, price: r.price } : r)))} />
        {rows.map((r, i) => (
          <div key={r.key} className={css.item} role="group" aria-label={`Item ${i + 1}`}>
            <label className={css.grow}>Where it comes from
              <select value={r.sizeId} onChange={(e) => { const s = stock.find((x) => x.sizeId === Number(e.target.value)); set(r.key, { sizeId: e.target.value, ...(s && { price: String(s.price) }) }); }}>
                <option value="">Order it from Shein</option>
                {stock.length > 0 && <optgroup label="In my inventory">{stock.map((s) => <option key={s.sizeId} value={s.sizeId}>{s.name}, {s.size} ({s.qty} left)</option>)}</optgroup>}
              </select>
            </label>
            {!r.sizeId && <label className={css.grow}>Item name{r.color && ` (${r.color})`}<input required minLength={2} maxLength={120} value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} /></label>}
            {!r.sizeId && <label>Size<input maxLength={20} value={r.size} onChange={(e) => set(r.key, { size: e.target.value })} /></label>}
            <label>Pieces<input required type="number" min={1} step={1} inputMode="numeric" value={r.n} onChange={(e) => set(r.key, { n: e.target.value })} /></label>
            <label>Selling price each<input required type="number" min={0} step={1} inputMode="numeric" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} /></label>
            {!r.sizeId && <label className={css.grow}>Shein link (optional)<input type="url" placeholder="https://" value={r.link} onChange={(e) => set(r.key, { link: e.target.value })} /></label>}
            {rows.length > 1 && <button type="button" className={css.text} onClick={() => setRows(rows.filter((x) => x !== r))}>Remove item {i + 1}</button>}
          </div>
        ))}
        <button type="button" className={css.soft} onClick={() => setRows([...rows, draft(next.current++)])}>Add another item</button>
      </fieldset>
      <fieldset className={css.wide}>
        <legend>{saved ? "Discount and delivery" : "Payment"}</legend>
        <div className={css.fields}>
          <label>Discount (Br)<input name="discount" type="number" min={0} step={1} inputMode="numeric" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
          <label>Delivery fee (Br)<input name="delivery_fee" type="number" min={0} step={1} inputMode="numeric" placeholder="0" value={delivery} onChange={(e) => setDelivery(e.target.value)} /></label>
          {!saved && <><label>Paid in advance (Br)<input name="prepaid" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" value={prepaid} onChange={(e) => setPrepaid(e.target.value)} /></label>
          <label>Paid with<select name="method">{PAY_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label></>}
        </div>
        <p className={css.sum}><span>Total <b>{money(total)}</b></span><span>Left to pay <b>{money(total - (saved?.paid ?? (Number(prepaid) || 0)))}</b></span></p>
      </fieldset>
    </>
  );
}
