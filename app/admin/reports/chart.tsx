"use client";
import { useState, type KeyboardEvent } from "react";
import { useAdminWords } from "../words";
import css from "../admin.module.css";

export type Bar = { name: string; short: string; sales: number; profit: number };

/** Round numbers for the side of the chart, always with 0 in between. */
function ticks(min: number, max: number) {
  const rough = (max - min) / 4 || 1, unit = 10 ** Math.floor(Math.log10(rough)), step = Math.max(1, [1, 2, 5, 10].find((k) => k * unit >= rough)! * unit);
  const all: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) all.push(v);
  return all;
}
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Sales and profit side by side. Point at, tap, or use the arrow keys to read one. The table below has every number. */
export function SalesChart({ bars }: { bars: Bar[] }) {
  const [at, setAt] = useState<number | null>(null), { t, br } = useAdminWords();
  const marks = ticks(Math.min(0, ...bars.map((b) => b.profit)), Math.max(1, ...bars.map((b) => Math.max(b.sales, b.profit))));
  const low = marks[0], high = marks.at(-1)!, y = (v: number) => ((v - low) / (high - low)) * 100;
  const every = Math.ceil(bars.length / 5), shown = at === null ? null : bars[at];
  const bar = (v: number) => ({ bottom: `${y(Math.min(0, v))}%`, height: `${y(Math.abs(v)) - y(0)}%` });
  function keys(e: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (move) { e.preventDefault(); setAt((n) => (n === null ? (move > 0 ? 0 : bars.length - 1) : Math.min(bars.length - 1, Math.max(0, n + move)))); }
    if (e.key === "Escape") setAt(null);
  }
  return (
    <section className={css.card}>
      <div className={css.charthead}>
        <h2>{t("Sales and profit over time")}</h2>
        <ul className={css.legend}><li data-series="sales">{t("Sales")}</li><li data-series="profit">{t("Profit")}</li></ul>
      </div>
      <div className={css.chart} role="group" tabIndex={0} aria-label={t("Chart of sales and profit. Use the left and right arrow keys to read each bar.")} onKeyDown={keys} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}>
        {marks.map((m) => <div key={m} className={css.tick} data-zero={m === 0 || undefined} style={{ bottom: `${y(m)}%` }}><span>{compact.format(m)}</span></div>)}
        <div className={css.bars}>
          {bars.map((b, i) => (
            <div key={b.name} data-on={i === at || undefined} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
              <i data-series="sales" style={bar(b.sales)} /><i data-series="profit" data-below={b.profit < 0 || undefined} style={bar(b.profit)} />
            </div>
          ))}
        </div>
        {shown && (
          <div className={css.tip} data-left={at! >= bars.length / 2 || undefined} style={{ "--at": (at! + .5) / bars.length } as React.CSSProperties}>
            <b>{shown.name}</b><span data-series="sales">{t("Sales")} <b>{br(shown.sales)}</b></span><span data-series="profit">{t("Profit")} <b>{br(shown.profit)}</b></span>
          </div>
        )}
      </div>
      <div className={css.axis} aria-hidden="true">{bars.map((b, i) => <span key={b.name}>{i % every === 0 ? b.short : ""}</span>)}</div>
      <p className={css.srlive} aria-live="polite">{shown && t("{name}: sales {sales}, profit {profit}", { name: shown.name, sales: br(shown.sales), profit: br(shown.profit) })}</p>
    </section>
  );
}
