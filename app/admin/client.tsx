"use client";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import type { StockChoice } from "@/lib/inventory";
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

/** A form that keeps what was typed when saving fails. fresh = empty it again after saving. */
export function ActionForm({ action, children, className, ask, fresh }: { action: (form: FormData) => Promise<Result>; children: ReactNode; className?: string; ask?: string; fresh?: boolean }) {
  const [busy, start] = useTransition(), [result, setResult] = useState<Result>(), [round, setRound] = useState(0);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || (ask && !confirm(ask))) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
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

type Draft = { key: number; sizeId: string; name: string; size: string; link: string; n: string; price: string };
const draft = (key: number): Draft => ({ key, sizeId: "", name: "", size: "", link: "", n: "1", price: "" });

/** The items of a new order, with the running total and what is left to pay. */
export function OrderItems({ stock }: { stock: StockChoice[] }) {
  const [rows, setRows] = useState([draft(0)]), next = useRef(1), [prepaid, setPrepaid] = useState("");
  const set = (key: number, part: Partial<Draft>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const total = rows.reduce((a, r) => a + (Number(r.n) || 0) * (Number(r.price) || 0), 0);
  return (
    <>
      <fieldset className={css.wide}>
        <legend>Items</legend>
        <input type="hidden" name="lines" value={JSON.stringify(rows.map(({ key: _, sizeId, ...r }) => (sizeId ? { sizeId: Number(sizeId), n: r.n, price: r.price } : r)))} />
        {rows.map((r, i) => (
          <div key={r.key} className={css.item} role="group" aria-label={`Item ${i + 1}`}>
            <label className={css.grow}>Where it comes from
              <select value={r.sizeId} onChange={(e) => { const s = stock.find((x) => x.sizeId === Number(e.target.value)); set(r.key, { sizeId: e.target.value, ...(s && { price: String(s.price) }) }); }}>
                <option value="">Order it from Shein</option>
                {stock.length > 0 && <optgroup label="In my inventory">{stock.map((s) => <option key={s.sizeId} value={s.sizeId}>{s.name}, {s.size} ({s.qty} left)</option>)}</optgroup>}
              </select>
            </label>
            {!r.sizeId && <label className={css.grow}>Item name<input required minLength={2} maxLength={120} value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} /></label>}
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
        <legend>Payment</legend>
        <div className={css.fields}>
          <label>Paid in advance (Br)<input name="prepaid" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" value={prepaid} onChange={(e) => setPrepaid(e.target.value)} /></label>
          <label>Paid with<select name="method">{PAY_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
        </div>
        <p className={css.sum}><span>Total <b>{money(total)}</b></span><span>Left to pay <b>{money(total - (Number(prepaid) || 0))}</b></span></p>
      </fieldset>
    </>
  );
}
