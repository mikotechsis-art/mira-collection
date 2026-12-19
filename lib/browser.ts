// Small helpers shared by the interactive parts. Call them from effects and event handlers only.
import gsap from "gsap";
import { drawArt, type ArtName } from "./art";

export const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;

export function load<T>(key: string, fallback: T): T {
  try { return (JSON.parse(localStorage.getItem("shop-" + key) ?? "null") as T | null) ?? fallback; } catch { return fallback; }
}
export function save(key: string, value: unknown) {
  try { localStorage.setItem("shop-" + key, JSON.stringify(value)); } catch { /* private mode: the page still works */ }
}

/* ── Moving product pictures: two are redrawn per frame, which keeps phones cool ── */
export type Drawing = { art: ArtName; color: string; seed: number; plain: boolean; seen: boolean };
const live = new Map<Element, Drawing>();
let turn = 0, seer: IntersectionObserver | undefined;
function tick() {
  if (document.hidden || calm()) return;
  // data-far marks blurred pieces at the back: redrawing them costs a fresh blur nobody can see.
  const on = [...live].filter(([cv, d]) => d.seen && !(cv as HTMLElement).dataset.far), now = performance.now() / 1000;
  for (let i = 0; i < Math.min(2, on.length); i++) {
    const [cv, d] = on[turn++ % on.length];
    drawArt(cv as HTMLCanvasElement, d.art, d.color, now, d.seed, d.plain);
  }
}
export function animatePicture(cv: HTMLCanvasElement, d: Drawing) {
  seer ??= new IntersectionObserver((es) => es.forEach((e) => { const x = live.get(e.target); if (x) x.seen = e.isIntersecting; }), { rootMargin: "60px" });
  if (!live.size) gsap.ticker.add(tick);
  live.set(cv, d); seer.observe(cv);
  return () => { seer?.unobserve(cv); live.delete(cv); if (!live.size) gsap.ticker.remove(tick); };
}

/* ── The piece itself travels to the bag ── */
export function flyToBag(pic: Element | null | undefined, from?: DOMRect) {
  const button = document.querySelector("#open-bag");
  if (!pic || !button || calm()) return;
  const r = from ?? pic.getBoundingClientRect(), b = button.getBoundingClientRect();
  if (!r.width) return;
  const c = Object.assign(document.createElement("canvas"), { width: 300, height: 360, className: "fly" });
  const w = Math.min(r.width, 300), left = r.left + (r.width - w) / 2, top = r.top + (r.height - w * 1.2) / 2;
  try { c.getContext("2d")?.drawImage(pic as HTMLCanvasElement | HTMLImageElement, 0, 0, 300, 360); } catch { return; }
  Object.assign(c.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${w * 1.2}px` });
  document.body.append(c);
  gsap.timeline({ onComplete: () => c.remove() })
    .to(c, { x: b.left + b.width / 2 - left - w / 2, duration: .65, ease: "power1.in" }, 0)
    .to(c, { y: b.top + b.height / 2 - top - w * .6, duration: .65, ease: "power2.out" }, 0)
    .to(c, { scale: .1, rotation: 18, duration: .65, ease: "power2.in" }, 0)
    .to(c, { opacity: 0, duration: .1 }, .58)
    .add(() => { gsap.fromTo("#bag-count", { scale: 1.5 }, { scale: 1, duration: .45, ease: "back.out(3)", overwrite: true }); }, .6);
}
