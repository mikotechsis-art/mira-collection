"use client";
import { HolidayTags, MonthGrid, monthNames } from "kenat";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAdminWords } from "@/app/admin/words";
import css from "@/app/admin/admin.module.css";
import { addDays, ethiopian, fromEthiopian, today } from "@/lib/dates";

type Props = { label: string; name: string; defaultValue: string; max: string };
const FIRST_YEAR = 2010;
const grid = (year: number, month: number) => MonthGrid.create({ year, month, weekStart: 1, weekdayLang: "amharic", holidayFilter: HolidayTags.PUBLIC });
const gregorian = new Intl.DateTimeFormat("am-ET-u-ca-gregory-nu-latn", { timeZone: "UTC", month: "long", year: "numeric" });

/** A date in a form. English uses the browser's own date box, Amharic an Ethiopian calendar. Both send YYYY-MM-DD. */
export function DateField({ label, name, defaultValue, max }: Props) {
  const { lang, day } = useAdminWords(), [typed, setValue] = useState(defaultValue), [open, setOpen] = useState(false);
  if (lang === "en") return <label>{label}<input type="date" name={name} value={typed} max={max} required onChange={(e) => setValue(e.target.value)} /></label>;
  const value = typed || defaultValue;
  return (
    <>
      <label>{label}<button type="button" className={css.date} aria-haspopup="dialog" onClick={() => setOpen(true)}>{day(value)}</button><input type="hidden" name={name} value={value} /></label>
      {open && <Calendar label={label} value={value} max={max} pick={setValue} close={() => setOpen(false)} />}
    </>
  );
}

function Calendar({ label, value, max, pick, close }: { label: string; value: string; max: string; pick: (day: string) => void; close: () => void }) {
  const { t, day } = useAdminWords(), box = useRef<HTMLDialogElement>(null), [at, setAt] = useState(value), [keyed, setKeyed] = useState(0);
  const { year, month, day: date } = ethiopian(at), { days, headers } = grid(year, month), last = ethiopian(max), now = today();
  const first = fromEthiopian(year, month, 1), end = addDays(first, days.filter(Boolean).length - 1);
  const isLast = year === last.year && month === last.month;
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); box.current?.querySelector<HTMLElement>("[data-at]")?.focus(); }, [keyed]);

  /** The same day of another month, or the nearest day that exists and can be chosen. */
  function show(y: number, m: number) {
    const start = fromEthiopian(y, m, 1), length = grid(y, m).days.filter(Boolean).length, to = addDays(start, Math.min(date, length) - 1);
    setAt(to > max ? max : to);
  }
  function choose(d: string) { pick(d); box.current?.close(); }
  function keys(e: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!move) return;
    e.preventDefault();
    const to = addDays(at, move);
    if (to <= max && to >= fromEthiopian(FIRST_YEAR, 1, 1)) { setAt(to); setKeyed((n) => n + 1); }
  }
  const cells = days.map((d) => d && { date: Number(d.ethiopian.day), day: addDays(first, Number(d.ethiopian.day) - 1), gregorian: d.gregorian.day, holidays: d.holidays });
  const holidays = cells.flatMap((c) => c?.holidays.map((h) => ({ date: c.date, name: h.name, estimated: h.tags.includes(HolidayTags.ESTIMATED) })) ?? []);
  const [from, to] = [first, end].map((d) => gregorian.format(new Date(`${d}T00:00:00Z`)));
  return (
    <dialog ref={box} className={css.calendar} aria-label={label} onClose={close} onClick={(e) => { if (e.target === e.currentTarget && e.detail) box.current?.close(); }}>
      <div>
        <div className={css.calhead}>
          <button type="button" aria-label={t("Previous month")} disabled={year === FIRST_YEAR && month === 1} onClick={() => (month === 1 ? show(year - 1, 13) : show(year, month - 1))}>‹</button>
          <select aria-label={t("Month")} value={month} onChange={(e) => show(year, Number(e.target.value))}>
            {monthNames.amharic.map((m, i) => <option key={m} value={i + 1} disabled={year === last.year && i + 1 > last.month}>{m}</option>)}
          </select>
          <select aria-label={t("Year")} value={year} onChange={(e) => show(Number(e.target.value), month)}>
            {Array.from({ length: last.year - FIRST_YEAR + 1 }, (_, i) => last.year - i).map((y) => <option key={y}>{y}</option>)}
          </select>
          <button type="button" aria-label={t("Next month")} disabled={isLast} onClick={() => (month === 13 ? show(year + 1, 1) : show(year, month + 1))}>›</button>
        </div>
        <p className="note">{from === to ? from : `${from} – ${to}`}</p>
        <div className={css.days} onKeyDown={keys}>
          {headers.map((h) => <span key={h} aria-hidden="true">{h}</span>)}
          {cells.map((c, i) => c ? (
            <button type="button" key={c.day} disabled={c.day > max} tabIndex={c.day === at ? 0 : -1} data-at={c.day === at || undefined} data-today={c.day === now || undefined} data-holiday={c.holidays.length > 0 || undefined}
              aria-pressed={c.day === value} aria-label={[headers[i % 7], day(c.day), ...c.holidays.map((h) => h.name)].join("፣ ")} onClick={() => choose(c.day)}>{c.date}<small>{c.gregorian}</small></button>
          ) : <i key={i} />)}
        </div>
        {holidays.length > 0 && <ul className={css.holidays}>{holidays.map((h) => <li key={h.date + h.name!}><b>{h.date}</b> {h.name}{h.estimated && ` ${t("(may move by a day)")}`}</li>)}</ul>}
        <div className={css.calfoot}>
          <button type="button" className={css.soft} disabled={now > max} onClick={() => choose(now)}>{t("Today")}</button>
          <button type="button" className={css.text} onClick={() => box.current?.close()}>{t("Close")}</button>
        </div>
      </div>
    </dialog>
  );
}
