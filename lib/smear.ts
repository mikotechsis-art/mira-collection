// Paints lipstick on a patch of skin. Positions are fractions of the canvas width.
import gsap from "gsap";
import { shade } from "./art";
import { calm } from "./browser";

type Mark = { col: string; seed: number; pts: [number, number][] };

export function createSkin(cv: HTMLCanvasElement, shades: Record<string, string>, firstTone: string) {
  const c = cv.getContext("2d")!, names = Object.keys(shades);
  let tone = firstTone, marks: Mark[] = [], current: Mark | null = null, color = shades[names[0]];
  const tweens = new Set<gsap.core.Tween>();

  const segment = (m: Mark, i: number) => { // one short smear made of fine bristle lines
    const s = cv.width, [x0, y0] = m.pts[i - 1], [x1, y1] = m.pts[i], W = Math.max(44, s * .075) / 2;
    const dx = (x1 - x0) * s, dy = (y1 - y0) * s, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    c.lineCap = "butt";
    for (let k = -9; k <= 9; k++) {
      if (i < 5 * Math.abs(Math.sin(k * 37.3 + m.seed))) continue; // feathered start
      const u = k / 9, r = Math.sin(k * 91.7 + m.seed) * .5 + .5, fade = Math.max(.12, 1 - (i / 130) * (1 + r)), o = u * W;
      c.globalAlpha = (.62 + .3 * r) * fade * (1 - .45 * u ** 4);
      c.strokeStyle = shade(m.col, r * .1 - .05 + (k === -4 || k === -3 ? .12 : 0)); c.lineWidth = (W / 9) * 2.3;
      c.beginPath(); c.moveTo(x0 * s + nx * o, y0 * s + ny * o); c.lineTo(x1 * s + nx * o, y1 * s + ny * o); c.stroke();
    }
    c.globalAlpha = 1;
  };
  const paint = () => {
    const w = cv.width, h = cv.height, g = c.createRadialGradient(w * .3, h * .2, 0, w * .4, h * .4, w * .9);
    g.addColorStop(0, shade(tone, .14)); g.addColorStop(1, shade(tone, -.16)); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (const m of marks) for (let i = 1; i < m.pts.length; i++) segment(m, i);
  };
  const start = (x: number, y: number) => {
    const m: Mark = { col: color, seed: marks.length * 3.7, pts: [[x, y]] };
    marks.push(m); if (marks.length > 40) marks.shift();
    return m;
  };
  const extend = (m: Mark, x: number, y: number) => {
    const [a, b] = m.pts[m.pts.length - 1], n = Math.floor(Math.hypot(x - a, y - b) / .008);
    for (let i = 1; i <= n; i++) { m.pts.push([a + ((x - a) * i) / n, b + ((y - b) * i) / n]); segment(m, m.pts.length - 1); }
  };
  const path = (i: number, q: number): [number, number] => [.14 + .72 * q, (((i + .5) / names.length) * cv.height) / cv.width + .016 * Math.sin(q * 5 + i)];
  const swipe = (name: string, instant = false) => {
    color = shades[name];
    const i = names.indexOf(name), m = start(...path(i, 0)), o = { q: 0 };
    if (instant || calm()) { for (let q = .02; q <= 1; q += .02) extend(m, ...path(i, q)); return; }
    const t = gsap.to(o, { q: 1, duration: .7, ease: "power2.inOut", onUpdate: () => extend(m, ...path(i, o.q)), onComplete: () => { tweens.delete(t); } });
    tweens.add(t);
  };
  const fit = () => {
    const d = Math.min(devicePixelRatio, 2), w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d);
    if (!w || (cv.width === w && cv.height === h)) return;
    cv.width = w; cv.height = h; paint();
  };
  const at = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width]; };
  const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); current = start(...at(e)); };
  const move = (e: PointerEvent) => { if (current) extend(current, ...at(e)); };
  const up = () => { current = null; };
  cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move);
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);

  fit(); paint();
  [...names].reverse().forEach((n) => swipe(n, true));
  const size = new ResizeObserver(fit); size.observe(cv);
  return {
    swipe,
    setTone(hex: string) { tone = hex; paint(); },
    wipe() { tweens.forEach((t) => t.kill()); tweens.clear(); marks = []; current = null; paint(); },
    destroy() {
      size.disconnect(); tweens.forEach((t) => t.kill());
      cv.removeEventListener("pointerdown", down); cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up); cv.removeEventListener("pointercancel", up);
    },
  };
}
