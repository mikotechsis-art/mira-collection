"use client";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, useState } from "react";
import { calm, flyToBag } from "@/lib/browser";
import { SHOP, type Product } from "@/lib/products";
import { useShop } from "./shop-provider";
import { useWords } from "./words";
import { Dialog, Picture, Swatches } from "./ui";

gsap.registerPlugin(useGSAP, Flip, ScrollTrigger);

/** The names of the sample products have a translation. The owner's own items are shown as they were written. */
export const nameOf = (p: Product, say: (text: string) => string) => (p.art ? say(p.name) : p.name);
const soldOut = (p: Product) => !!p.stock && !p.sizes?.length;

export function Products({ samples }: { samples: boolean }) {
  const { add, products } = useShop(), { t, say, money } = useWords(), types = ["All", ...new Set(products.map((p) => p.type))];
  const grid = useRef<HTMLDivElement>(null), before = useRef<Flip.FlipState>(null);
  const [type, setType] = useState("All");
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Product | null>(null);
  const colorOf = (p: Product) => picked[p.id] ?? Object.keys(p.colors)[0] ?? "";

  function filter(next: string) {
    const cards = gsap.utils.toArray<HTMLElement>(grid.current!.children);
    Flip.killFlipsOf(cards); gsap.killTweensOf(cards); gsap.set(cards, { clearProps: "all" });
    before.current = calm() ? null : Flip.getState(cards);
    setType(next);
  }
  useGSAP(() => {
    if (before.current) {
      Flip.from(before.current, {
        duration: .5, ease: "power3.out", onComplete: () => ScrollTrigger.refresh(),
        onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: .92 }, { opacity: 1, scale: 1, duration: .35, ease: "power2.out", clearProps: "opacity,transform" }),
      });
      before.current = null;
    }
    ScrollTrigger.refresh();
  }, { dependencies: [type] });

  // Each picture starts soft at the bottom of the screen and is sharp well before the middle.
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion:no-preference)", () => {
      gsap.utils.toArray<HTMLElement>(".pic", grid.current).forEach((pic) => gsap.fromTo(pic,
        { y: 56, scale: .94, filter: "blur(12px)" },
        { y: 0, scale: 1, filter: "blur(0px)", ease: "none", scrollTrigger: { trigger: pic.parentElement, start: "top bottom", end: "top 60%", scrub: true } }));
    });
  }, { scope: grid });

  const pick = (p: Product) => (color: string) => setPicked((x) => ({ ...x, [p.id]: color }));

  return (
    <section className="shop band" id="shop">
      <div className="head">
        <h2>{samples ? t("Pick a piece, pick its colour") : t("Pick your piece")}</h2>
        {types.length > 2 && <div id="filters" role="group" aria-label={t("Filter products")}>
          {types.map((x) => <button key={x} className="chip" aria-pressed={x === type} onClick={() => filter(x)}>{say(x)}</button>)}
        </div>}
      </div>
      {!products.length && <p>{t("New pieces are on their way. Please check back soon.")}</p>}
      <div id="grid" ref={grid}>
        {products.map((p) => (
          <article key={p.id} className="card" data-id={p.id} data-type={p.type} hidden={type !== "All" && p.type !== type}>
            <button className="pic" aria-label={t("View {name}", { name: nameOf(p, say) })} onClick={() => setOpen(p)}><Picture product={p} color={colorOf(p)} /></button>
            <h3>{nameOf(p, say)}</h3>
            <div className="meta"><span className="price">{money(p.price)}</span></div>
            <div className="meta">
              <Swatches label={t("Colour of {name}", { name: nameOf(p, say) })} options={p.colors} value={colorOf(p)} onPick={pick(p)} />
              {soldOut(p) ? <button className="add" disabled>{t("Sold out")}</button> : p.sizes && p.sizes.length !== 1
                ? <button className="add" aria-label={t("Choose a size for {name}", { name: nameOf(p, say) })} onClick={() => setOpen(p)}>{t("Size")}</button>
                : <button className="add" aria-label={t("Add {name}", { name: nameOf(p, say) })} onClick={(e) => { add({ id: p.id, color: colorOf(p), size: p.sizes?.[0] }); flyToBag(e.currentTarget.closest(".card")?.querySelector(".pic")?.firstElementChild); }}>{t("Add")}</button>}
            </div>
          </article>
        ))}
      </div>
      {samples && SHOP.sample && <p className="note" id="sample">{t("Sample products and prices, shown until the real stock is added.")}</p>}
      <Dialog id="item" open={!!open} onClose={() => setOpen(null)} labelledBy="item-name">
        {open && <Item key={open.id} product={open} color={colorOf(open)} onColor={pick(open)} onClose={() => setOpen(null)} />}
      </Dialog>
    </section>
  );
}

function Item({ product: p, color, onColor, onClose }: { product: Product; color: string; onColor: (c: string) => void; onClose: () => void }) {
  const { add } = useShop(), { t, say, money } = useWords(), pic = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(p.sizes?.includes("M") ? "M" : p.sizes?.[0]);
  return (
    <div className="itemin">
      <div ref={pic}><Picture product={p} color={color} width={720} height={864} /></div>
      <div className="info">
        <div className="top"><h2 id="item-name">{nameOf(p, say)}</h2><button className="x" aria-label={t("Close")} onClick={onClose}>&times;</button></div>
        <b className="price">{money(p.price)}</b>
        {p.about && <p>{say(p.about)}</p>}
        {color && <fieldset><legend>{t("Colour")}</legend><Swatches label={t("Colour")} options={p.colors} value={color} onPick={onColor} /></fieldset>}
        {!!p.sizes?.length && (
          <fieldset><legend>{t("Size")}</legend>
            <div className="sizes">{p.sizes.map((s) => <label key={s} className="size"><input type="radio" name="item-size" value={s} checked={s === size} onChange={() => setSize(s)} />{s}</label>)}</div>
          </fieldset>
        )}
        <button className="btn" id="item-add" disabled={soldOut(p)} onClick={() => { add({ id: p.id, color, size }); flyToBag(pic.current?.firstElementChild); onClose(); }}>{soldOut(p) ? t("Sold out") : t("Add to bag")}</button>
      </div>
    </div>
  );
}
