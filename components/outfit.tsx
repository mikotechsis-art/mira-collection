"use client";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";
import { flyToBag } from "@/lib/browser";
import { byId, LOOK } from "@/lib/products";
import { useShop } from "./shop-provider";
import { useWords } from "./words";
import { Picture } from "./ui";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const look = LOOK.flatMap((l) => { const p = byId(l.id); return p && l.color in p.colors ? [{ ...l, p }] : []; });
const sizeOf = (sizes?: string[]) => (sizes?.includes("M") ? "M" : sizes?.[0]);

export function Outfit() {
  const section = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null);
  const { add } = useShop(), { t, say, money } = useWords();

  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion:no-preference)", () => {
      const st = stage.current!;
      const tl = gsap.timeline({ scrollTrigger: { trigger: section.current, start: "top top", end: "+=130%", pin: true, scrub: .6, invalidateOnRefresh: true } });
      look.forEach((l, i) => tl.fromTo(st.children[i], {
        x: () => (st.offsetWidth * l.from[0]) / 100, y: () => (st.offsetHeight * l.from[1]) / 100,
        rotation: l.from[2], scale: .8, filter: "blur(14px)",
      }, { x: 0, y: 0, rotation: 0, scale: 1, filter: "blur(0px)", duration: 1, ease: "power2.out" }, i * .32));
      tl.to({}, { duration: .4 });
    });
  }, { scope: section });

  function addAll() {
    add(...look.map((l) => ({ id: l.id, color: l.color, size: sizeOf(l.p.sizes) })));
    look.forEach((_, i) => setTimeout(() => flyToBag(stage.current?.children[i]), i * 70));
  }
  if (!look.length) return null;
  // The outer div stays put while ScrollTrigger wraps the section to pin it.
  return (
    <div>
      <section className="look" id="look" ref={section}>
        <div id="stage" ref={stage} role="img" aria-label={t("An outfit laid out flat: {names}", { names: look.map((l) => say(l.p.name)).join(", ") })}>
          {look.map((l) => <Picture key={l.id} product={l.p} color={l.color} width={600} height={720} plain style={{ position: "absolute", left: `${l.x}%`, top: `${l.y}%`, width: `${l.w}%`, height: "auto" }} />)}
        </div>
        <div className="looktext">
          <h2>{t("The whole outfit")}</h2>
          <ul id="looklist">{look.map((l) => <li key={l.id}><span>{say(l.p.name)}</span><span className="price">{money(l.p.price)}</span></li>)}</ul>
          <button className="btn" id="add-look" onClick={addAll}>{t("Add the outfit, {price}", { price: money(look.reduce((a, l) => a + l.p.price, 0)) })}</button>
          <small>{t("Clothes are added in size M. You can change that in your bag.")}</small>
        </div>
      </section>
    </div>
  );
}
