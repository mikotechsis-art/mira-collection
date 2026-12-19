"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { placeOrder } from "@/app/actions";
import { load, save } from "@/lib/browser";
import { money, SHOP } from "@/lib/products";
import { lineKey, useShop } from "./shop-provider";
import { Dialog, Picture } from "./ui";

export function BagButton() {
  const { bag, openBag } = useShop(), n = bag.reduce((a, l) => a + l.n, 0);
  return <button id="open-bag" className="bagbtn" aria-label={`Open bag, items: ${n}`} onClick={() => openBag(true)}>Bag <b id="bag-count">{n}</b></button>;
}

const NOBODY = { name: "", phone: "", address: "" };

export function Bag() {
  const router = useRouter(), { find, bag, setCount, setSize, clear, bagOpen, openBag } = useShop();
  const [who, setWho] = useState(NOBODY), [error, setError] = useState(""), [done, setDone] = useState<{ number: number; total: number } | null>(null);
  const [busy, start] = useTransition(), key = useRef(""), trap = useRef<HTMLInputElement>(null);
  const total = bag.reduce((a, l) => a + find(l.id)!.price * l.n, 0);

  useEffect(() => setWho({ ...NOBODY, ...load("who", NOBODY) }), []);
  useEffect(() => { key.current = ""; setError(""); if (bag.length) setDone(null); }, [bag]); // a changed bag is a new order

  const field = (k: keyof typeof NOBODY) => ({
    id: k, value: who[k], required: true,
    onChange: (e: { target: { value: string } }) => { const next = { ...who, [k]: e.target.value }; setWho(next); save("who", next); },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    key.current ||= newKey(); // sending again after a lost reply never makes a second order
    start(async () => {
      try {
        const r = await placeOrder({ key: key.current, ...who, lines: bag, total, website: trap.current?.value });
        if (r.ok) { clear(); setDone(r); router.refresh(); } else setError(r.error);
      } catch { setError("No connection to the shop. Check your internet and try again."); }
    });
  }

  return (
    <Dialog id="bag" open={bagOpen} onClose={() => openBag(false)} labelledBy="bag-title">
      <div className="top"><h2 id="bag-title">{done ? "Order placed" : "Your bag"}</h2><button className="x" aria-label="Close bag" onClick={() => openBag(false)}>&times;</button></div>
      <div role="status">
        {done && <div className="done"><p>Your order number is <b id="order-number">{done.number}</b>. The total is {money(done.total)}.</p><p>The shop will call {who.phone} to confirm stock, payment and delivery.</p></div>}
      </div>
      {!bag.length && !done && <p className="empty">Nothing here yet. Add a piece you like and it will show up here.</p>}
      <div id="lines">
        {bag.map((l) => {
          const p = find(l.id)!, k = lineKey(l), most = p.stock?.[l.size!] ?? 20;
          return (
            <div className="line" key={k}>
              <Picture product={p} color={l.color} width={180} height={216} still />
              <div>
                <b>{p.name}</b><small>{l.color && `${l.color}, `}{money(p.price)}</small>
                {p.sizes && <select aria-label={`Size of ${p.name}`} value={l.size} onChange={(e) => setSize(k, e.target.value)}>{p.sizes.map((s) => <option key={s}>{s}</option>)}</select>}
              </div>
              <div className="qty">
                <button aria-label={`Remove one ${p.name}`} onClick={() => setCount(k, l.n - 1)}>&minus;</button><b>{l.n}</b>
                <button aria-label={`Add one ${p.name}`} disabled={l.n >= Math.min(20, most)} onClick={() => setCount(k, l.n + 1)}>+</button>
              </div>
            </div>
          );
        })}
      </div>
      {!!bag.length && (
        <div id="checkout">
          <form onSubmit={submit}>
            <label>Your name<input autoComplete="name" minLength={2} maxLength={80} {...field("name")} /></label>
            <label>Phone number<input type="tel" autoComplete="tel" maxLength={30} {...field("phone")} /></label>
            <label>Delivery address<input autoComplete="street-address" minLength={4} maxLength={300} {...field("address")} /></label>
            <input ref={trap} className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            <div className="total"><span>Total</span><b id="total">{money(total)}</b></div>
            <button className="btn" id="place" disabled={busy}>{busy ? "Placing order" : "Place order"}</button>
            <p role="alert" className="error">{error}</p>
            {SHOP.phone && <p>Questions? Call <a href={`tel:${SHOP.phone.replace(/[^+\d]/g, "")}`}>{SHOP.phone}</a></p>}
          </form>
        </div>
      )}
    </Dialog>
  );
}

// crypto.randomUUID is missing on plain http, for example when testing on a phone over Wi-Fi.
function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  return [...b].map((v, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + v.toString(16).padStart(2, "0")).join("");
}
