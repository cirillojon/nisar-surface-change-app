import { useId, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

const enhanced = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
const monthTitle = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });
const fullDate = new Intl.DateTimeFormat("en", { dateStyle: "long" });
const pad = (n) => String(n).padStart(2, "0");

// These are local calendar dates, never instants parsed as UTC.
function key(date) {
  return `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dayInMonth(date, offset, day) {
  const next = new Date(date);
  next.setMonth(next.getMonth() + offset, day);
  return next;
}

function stepMonth(date, offset) {
  return dayInMonth(date, offset, Math.min(date.getDate(), dayInMonth(date, offset + 1, 0).getDate()));
}

function Calendar({ label, value, min, max, choose }) {
  const today = key(new Date());
  const clamp = (s) => s < min ? min : s > max ? max : s;
  const [cursor, setCursor] = useState(() => clamp(value || today));
  const date = new Date(cursor + "T12:00:00");
  const first = dayInMonth(date, 0, 1);
  const count = dayInMonth(date, 1, 0).getDate();
  const active = useRef(null);
  const moveFocus = useRef(true);

  useLayoutEffect(() => {
    if (moveFocus.current) active.current?.focus({ preventScroll: true });
    moveFocus.current = false;
  }, [cursor]);

  function move(d, focus = false) {
    const next = d.getFullYear() > 9999 ? max : d.getFullYear() < 1 ? min : clamp(key(d));
    if (next === cursor) return;
    moveFocus.current = focus;
    setCursor(next);
  }

  function navigate(e) {
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
      Home: -date.getDay(), End: 6 - date.getDay() };
    if (Object.hasOwn(days, e.key)) move(dayInMonth(date, 0, date.getDate() + days[e.key]), true);
    else if (e.key === "PageUp" || e.key === "PageDown") {
      move(stepMonth(date, (e.key === "PageUp" ? -1 : 1) * (e.shiftKey ? 12 : 1)), true);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  return <>
    <div className="calendar-nav">
      <button type="button" aria-label="Previous month" disabled={key(first) <= min} onClick={() => move(stepMonth(date, -1))}><ChevronLeft size={16} /></button>
      <strong aria-live="polite">{monthTitle.format(date)}</strong>
      <button type="button" aria-label="Next month" disabled={key(dayInMonth(date, 0, count)) >= max} onClick={() => move(stepMonth(date, 1))}><ChevronRight size={16} /></button>
    </div>
    <div className="calendar-days" role="group" aria-label={`Choose ${label.toLowerCase()}`}>
      {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => <span key={d} aria-hidden="true">{d}</span>)}
      {Array.from({ length: count }, (_, i) => {
        const day = dayInMonth(date, 0, i + 1);
        const iso = key(day);
        return <button key={iso} type="button" aria-label={fullDate.format(day)}
          aria-pressed={value === iso} aria-current={iso === today ? "date" : undefined}
          disabled={iso !== clamp(iso)} tabIndex={iso === cursor ? 0 : -1} ref={iso === cursor ? active : null}
          style={!i ? { gridColumnStart: first.getDay() + 1 } : undefined}
          onKeyDown={navigate} onClick={() => choose(iso)}>{i + 1}</button>;
      })}
    </div>
    <div className="calendar-actions">
      <button type="button" disabled={!value} onClick={() => choose("")}>Clear</button>
      <button type="button" disabled={today !== clamp(today)} onClick={() => choose(today)}>Today</button>
    </div>
  </>;
}

// Keep the editable native date and its validation. The popover also works inside
// a modal dialog and escapes the clipping of scrollable sidebars and sheets.
export default function DateField({ label, value, onChange, min, max }) {
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);

  function close() {
    panel.current.hidePopover();
    trigger.current.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!open) return;
    const node = panel.current;
    function place() {
      const rect = trigger.current.getBoundingClientRect();
      const left = Math.min(rect.right - node.offsetWidth, window.innerWidth - node.offsetWidth - 8);
      const below = rect.bottom + 6;
      const top = below + node.offsetHeight <= window.innerHeight - 8 ? below : rect.top - node.offsetHeight - 6;
      node.style.left = Math.max(8, left) + "px";
      node.style.top = Math.max(8, top) + "px";
    }
    place();
    const escape = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const dismiss = (e) => {
      if (!node.contains(e.target) && e.target !== trigger.current) node.hidePopover();
    };
    node.addEventListener("keydown", escape);
    document.addEventListener("focusin", dismiss);
    const observer = new ResizeObserver(place);
    observer.observe(node);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      node.removeEventListener("keydown", escape);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  return <div className="date-field">
    <label htmlFor={id}>{label}</label>
    <div className="date-entry">
      <input id={id} type="date" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (enhanced && e.altKey && e.key === "ArrowDown") { e.preventDefault(); panel.current.showPopover(); }
        }} />
      {enhanced && <>
        <button type="button" ref={trigger} aria-label={`Open ${label} calendar`} aria-haspopup="dialog"
          aria-expanded={open} aria-controls={id + "-calendar"} popoverTarget={id + "-calendar"}>
          <CalendarDays size={16} />
        </button>
        <div popover="auto" role="dialog" className="calendar" ref={panel} id={id + "-calendar"}
          aria-label={`${label} calendar`} onToggle={(e) => setOpen(e.currentTarget.matches(":popover-open"))}>
          {open && <Calendar label={label} value={value} min={min || "0001-01-01"} max={max || "9999-12-31"}
            choose={(next) => { onChange(next); close(); }} />}
        </div>
      </>}
    </div>
  </div>;
}
