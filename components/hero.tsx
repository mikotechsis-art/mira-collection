"use client";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createSilk, rgb } from "@/lib/art";
import { calm, load, save } from "@/lib/browser";
import { money, PRODUCTS, SHOP } from "@/lib/products";
import { Picture, Swatches } from "./ui";
import { useWords } from "./words";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const DYES: Record<string, string> = { Raspberry: "#b30f46", Tangerine: "#c23a06", Violet: "#6531c4", Cobalt: "#1743c4", Plum: "#651245" };
const letters = [...SHOP.name];
const CLOTHES = PRODUCTS.filter((p) => p.type === "Clothes").slice(0, 6);
const pale = (hex: string) => rgb(hex).map((v) => v + (1 - v) * .76);

export function Hero({ captions }: { captions: boolean }) {
  const { t, say, money } = useWords();
  const hero = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), word = useRef<HTMLHeadingElement>(null), ring = useRef<HTMLDivElement>(null);
  const [front, setFront] = useState(0);
  const [dye, setDye] = useState("Raspberry");
  const color = useRef(pale(DYES.Raspberry)), mouse = useRef({ x: 0, y: 0, on: false });
  const water = useRef({ trail: new Float32Array(24), slot: 0, zoom: 1.35, draw: () => {} });

  /* Silk you can stir, and a name that stretches like jersey towards the pointer */
  useEffect(() => {
    const el = hero.current!, cv = canvas.current!, title = word.current!, w = water.current;
    const spans = [...title.children] as HTMLElement[], widths = spans.map(() => 100), silk = createSilk(cv);
    let visible = true, lastWidth = 0;
    w.draw = () => silk?.(color.current, performance.now() / 1000 + 20, w.zoom, 3, .8, w.trail);
    const fitWord = () => {
      spans.forEach((s, i) => { widths[i] = 100; s.style.fontVariationSettings = '"wdth" 100'; });
      title.style.setProperty("--size", "100px");
      const full = spans.reduce((a, s) => a + s.offsetWidth, 0) || 1;
      title.style.setProperty("--size", `${Math.min((title.clientWidth / full) * 86, innerHeight * .62)}px`);
    };
    const size = new ResizeObserver(() => {
      const q = Math.min(1, 1100 / Math.max(el.clientWidth, el.clientHeight));
      w.zoom = el.clientWidth < el.clientHeight ? 2 : 1.35;
      cv.width = el.clientWidth * q; cv.height = el.clientHeight * q; w.draw();
      if (lastWidth !== innerWidth) { lastWidth = innerWidth; fitWord(); }
    });
    const seen = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; });
    const tick = (_: number, dt: number) => {
      if (!visible || document.hidden || calm()) return;
      for (let i = 2; i < 24; i += 3) w.trail[i] = Math.max(0, w.trail[i] - dt / 2400);
      w.draw();
      const left = title.getBoundingClientRect().left;
      const mid = spans.map((s) => left + s.offsetLeft + s.offsetWidth / 2);
      spans.forEach((s, i) => {
        const want = mouse.current.on ? 70 + 80 * Math.exp(-(((mid[i] - mouse.current.x) / (innerWidth * .16)) ** 2)) : 100;
        if (Math.abs(want - widths[i]) < .1) return;
        widths[i] += (want - widths[i]) * .09;
        s.style.fontVariationSettings = `"wdth" ${widths[i].toFixed(1)}`;
      });
    };
    size.observe(el); seen.observe(el); gsap.ticker.add(tick);
    document.fonts.ready.then(() => { if (title.isConnected) { fitWord(); ScrollTrigger.refresh(); } });
    return () => { size.disconnect(); seen.disconnect(); gsap.ticker.remove(tick); };
  }, []);

  useEffect(() => { const saved = load("dye", ""); if (Object.hasOwn(DYES, saved)) setDye(saved); }, []);
  useEffect(() => {
    const hex = DYES[dye], to = { r: color.current[0], g: color.current[1], b: color.current[2] }, [r, g, b] = pale(hex);
    document.documentElement.style.setProperty("--dye", hex);
    const tween = gsap.to(to, { r, g, b, duration: calm() ? 0 : .8, ease: "power2.out", onUpdate: () => { color.current = [to.r, to.g, to.b]; water.current.draw(); } });
    return () => { tween.kill(); };
  }, [dye]);

  /* The clothes stand in a ring. Scrolling turns it: far pieces are small and blurred, the front one is sharp. */
  useGSAP(() => {
    const pieces = gsap.utils.toArray<HTMLElement>(".piece"), n = pieces.length, at = { turn: 0 };
    if (!n) return;
    let reach = 0, blurry = true;
    const place = () => {
      const step = Math.floor(at.turn), part = at.turn - step;
      const turn = step + part * part * (3 - 2 * part); // each piece rests at the front for a moment
      pieces.forEach((el, i) => {
        const a = ((i - turn) / n) * Math.PI * 2, far = (1 - Math.cos(a)) / 2, blur = blurry ? 13 * far ** .6 : 0;
        Object.assign(el.style, {
          transform: `translate(-50%,${(-6 * far).toFixed(2)}%) translateX(${(Math.sin(a) * reach).toFixed(1)}px) scale(${(1 - .5 * far).toFixed(4)})`,
          opacity: `${1 - .45 * far}`, zIndex: `${Math.round(100 - far * 100)}`, filter: blur < .4 ? "none" : `blur(${blur.toFixed(1)}px)`,
        });
        const pic = el.firstElementChild as HTMLElement;
        if (blur > 4) pic.dataset.far = "1"; else delete pic.dataset.far;
      });
      setFront(Math.round(turn) % n);
    };
    const measure = () => { reach = ring.current!.clientWidth * .36; place(); };
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion:no-preference)", () => {
      blurry = true; measure();
      gsap.to(at, { turn: n - 1, ease: "none", onUpdate: place, scrollTrigger: { trigger: hero.current, start: "top top", end: `+=${(n - 1) * 50}%`, pin: true, scrub: .5, onRefresh: measure } });
    });
    mm.add("(prefers-reduced-motion:reduce)", () => {
      blurry = false; at.turn = 0; measure();
      addEventListener("resize", measure);
      return () => removeEventListener("resize", measure);
    });
  }, { scope: hero });

  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion:no-preference)", () => {
      gsap.from("#word span", { yPercent: 60, opacity: 0, duration: .9, ease: "power3.out", stagger: { amount: .28, ease: "power2.out" } });
      gsap.from(".herofoot", { opacity: 0, y: 14, duration: .6, delay: .3, ease: "power2.out" });
    });
  }, { scope: hero });

  function ripple(x: number, y: number) {
    if (calm()) return;
    const r = hero.current!.getBoundingClientRect(), w = water.current;
    w.trail.set([((x - r.left) / r.height) * w.zoom, (1 - (y - r.top) / r.height) * w.zoom, 1], w.slot * 3);
    w.slot = (w.slot + 1) % 8;
  }
  function move(e: PointerEvent) {
    const m = mouse.current, far = !m.on || Math.hypot(e.clientX - last.current[0], e.clientY - last.current[1]) > 45;
    m.x = e.clientX; m.on = true;
    if (far) { last.current = [e.clientX, e.clientY]; ripple(e.clientX, e.clientY); }
  }
  const last = useRef([0, 0]), leave = () => { mouse.current.on = false; };

  const shown = CLOTHES[front];
  // The outer div stays put while ScrollTrigger wraps the section to pin it.
  return (
    <div id="top">
    <section className="hero" ref={hero} onPointerMove={move} onPointerDown={(e) => ripple(e.clientX, e.clientY)} onPointerLeave={leave} onPointerCancel={leave}>
      <canvas id="silk" ref={canvas} aria-hidden="true" />
      <div id="ring" ref={ring}>
      <h1 id="word" ref={word} aria-label={SHOP.name}>
        {letters.map((c, i) => <span key={i} aria-hidden="true">{c === " " ? "\u00a0" : c}</span>)}
      </h1>
        {CLOTHES.map((p) => <div key={p.id} className="piece"><Picture product={p} color={Object.keys(p.colors)[0]} width={600} height={720} plain /></div>)}
      </div>
      <div className="herofoot">
        <div>
          <p className="lead">{t("Clothes, bags and beauty, in colours you can play with.")}</p>
          <a className="btn" href="#shop">{t("Shop the collection")}</a>
        </div>
        {captions && shown && <p id="front"><b>{say(shown.name)}</b>{money(shown.price)}</p>}
        <fieldset id="dyes" data-alone={!captions || undefined}><legend>{t("Dye the silk")}</legend>
          <Swatches label={t("Dye the silk")} options={DYES} value={dye} onPick={(name, el) => { setDye(name); save("dye", name); const r = el.getBoundingClientRect(); ripple(r.left + 22, r.top + 22); }} />
        </fieldset>
      </div>
    </section>
    </div>
  );
}
