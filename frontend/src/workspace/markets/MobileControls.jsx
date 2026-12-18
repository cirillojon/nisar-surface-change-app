import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

// Custom FISAR navigation marks. The shared two-tone strokes keep the detail
// legible at tab size, without borrowing the colors used for market movement.
const marks = {
  map: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <ellipse cx="12" cy="12" rx="3.8" ry="8.25" transform="rotate(23 12 12)" />
      <path
        className="fm-accent"
        d="M4 11C1.8 13 1 15 2 16.2c1.5 1.8 7.6 1.3 13-1.2s8.2-5.5 7.2-7.3c-.5-.9-1.7-1.3-3.5-1.3"
      />
    </>
  ),
  briefing: (
    <>
      <path d="M4.5 18.75V5A2 2 0 0 1 6.5 3H19a2 2 0 0 1 2 2v13.5a2.5 2.5 0 0 1-2.5 2.5H4.75A2.75 2.75 0 0 1 2 18.25V8" />
      <path d="M8 12h9.5M8 16.25h5.5" />
      <path className="fm-accent" d="M8 7.6h9.5" />
    </>
  ),
  panel: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="4" />
      <path d="M3 11.5h18" />
      <path className="fm-accent" d="M9.5 15.7h5" />
    </>
  ),
  research: (
    <>
      <circle cx="10.5" cy="10.5" r="8.25" />
      <path d="m16.5 16.5 5.1 5.1" strokeWidth="2.3" />
      <path className="fm-accent" d="M7 12.8V11m3.5 1.8V6.4m3.5 6.4V9" />
    </>
  ),
  following: (
    <>
      <path d="M5 9V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v15.7L12 17l-7 3.7V15" />
      <path className="fm-accent" d="M2 12h5.5l2-4.5 3 7 1.8-4H16" />
    </>
  ),
};

export function DestinationMark({ name }) {
  return (
    <svg
      className="fm-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {marks[name]}
    </svg>
  );
}

// During momentum scrolling, a browser can use a tap to stop the scroll and
// omit click entirely. Commit a stationary tap on release through the button's
// normal click path, cancelling only its synthesized click. Keep native scroll,
// selects, keyboard, mouse and assistive-tech activation intact.
export function NavigationStrip({ as: Element = "div", ...props }) {
  const tap = useRef(null);
  function start(e) {
    const button = e.target.closest("button:enabled");
    const touch = e.touches[0];
    tap.current = button && e.touches.length === 1 ? { button, touch, time: e.timeStamp } : null;
  }
  function cancel() {
    tap.current = null;
  }
  function moved(touch) {
    const origin = tap.current?.touch;
    return (
      !origin ||
      origin.identifier !== touch.identifier ||
      Math.hypot(touch.clientX - origin.clientX, touch.clientY - origin.clientY) > 10
    );
  }
  function end(e) {
    const press = tap.current;
    const touch = e.changedTouches[0];
    const valid = press && !e.touches.length && !moved(touch) && e.timeStamp - press.time < 500;
    cancel();
    if (!valid || !e.cancelable || e.defaultPrevented) return;
    if (!press.button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return;
    e.preventDefault();
    press.button.click();
  }
  return (
    <Element
      {...props}
      onTouchStart={start}
      onTouchMove={(e) => {
        if (moved(e.changedTouches[0])) cancel();
      }}
      onTouchCancel={cancel}
      onTouchEnd={end}
    />
  );
}

// Drag the actual sheet from its header. Its contents scroll independently.
// Move by transform while dragging. Commit the selected position on release.
export function SheetHeader({ stage, onStage, children }) {
  const drag = useRef(null);
  const settling = useRef(null);
  const moved = useRef(false);
  const modal = stage == null;

  // A native fling can swallow the next tap. Only take over touches that
  // have already started moving the sheet, never the scrolling list below.
  const header = useRef(null);
  useEffect(() => {
    const element = header.current;
    const preventFling = (e) => {
      if (drag.current?.sheet && e.cancelable && e.touches.length === 1) e.preventDefault();
    };
    element.addEventListener("touchmove", preventFling, { passive: false });
    return () => element.removeEventListener("touchmove", preventFling);
  }, []);

  function settle(sheet, top, dismiss = false) {
    const offset = top - sheet.getBoundingClientRect().top;
    if (!offset || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (dismiss) onStage(0);
      return;
    }
    settling.current = sheet.animate(
      [
        { transform: "translateY(" + offset + "px)" },
        { transform: dismiss ? "translateY(100%)" : "translateY(0)" },
      ],
      { duration: dismiss ? 180 : 310, easing: dismiss ? "ease-out" : "cubic-bezier(.32,.72,0,1)" },
    );
    // Restore focus only after the dock has left its inert state.
    if (dismiss) settling.current.onfinish = () => flushSync(() => onStage(0));
  }

  function start(e) {
    if (modal && !e.currentTarget.closest("[data-phone]")) return;
    if (!e.isPrimary || e.button !== 0 || e.target.closest("button:not(.fm-handle), a, input, select"))
      return;
    // Catch a fast first move outside the grip without redirecting a tap on the button.
    const target = e.target.closest(".fm-handle") || e.currentTarget;
    target.setPointerCapture(e.pointerId);
    moved.current = false;
    drag.current = { id: e.pointerId, y: e.clientY, x: e.clientX, time: e.timeStamp };
  }

  function move(e) {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    const delta = e.clientY - d.y;
    if (!d.sheet) {
      if (Math.abs(delta) < 6) return;
      if (Math.abs(delta) < Math.abs(e.clientX - d.x)) {
        drag.current = null;
        return;
      }
      moved.current = true;
      d.sheet = e.currentTarget.closest(".sidebar");
      d.top = d.sheet.getBoundingClientRect().top;
      settling.current?.cancel();
      d.sheet.dataset.dragging = delta > 0 ? "down" : "up";
      const body = d.sheet.parentElement;
      d.min = modal ? 0 : body.querySelector(".map-header").getBoundingClientRect().bottom - d.top;
      d.max = modal
        ? d.sheet.offsetHeight
        : body.querySelector(".mr-destinations").getBoundingClientRect().top -
          d.top -
          e.currentTarget.offsetHeight -
          54;
      d.origin = d.top - d.sheet.getBoundingClientRect().top;
    }
    const clamped = Math.max(d.min, Math.min(d.max, delta));
    const distance = clamped + Math.sign(delta - clamped) * Math.sqrt(Math.abs(delta - clamped));
    d.sheet.style.transform = "translateY(" + (d.origin + distance) + "px)";
    if (e.timeStamp - d.time > 35) {
      d.velocity = (e.clientY - (d.last ?? d.y)) / (e.timeStamp - d.time);
      d.time = e.timeStamp;
      d.last = e.clientY;
    }
  }

  function finish(e) {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    drag.current = null;
    const sheet = d.sheet;
    if (!sheet) return;
    const top = sheet.getBoundingClientRect().top;
    const dy = e.clientY - d.y;
    const speed = e.timeStamp - d.time < 100 ? d.velocity || 0 : 0;
    const projected = dy + speed * 140;
    const release = e.type === "pointerup" && Math.abs(dy) >= 12;
    delete sheet.dataset.dragging;
    sheet.style.transform = "";
    if (release && modal && projected > 100) return settle(sheet, top, true);
    if (release && !modal && Math.abs(projected) > 42) {
      const step = Math.abs(projected) > Math.max(180, window.innerHeight * 0.36) ? 2 : 1;
      const next = Math.min(2, Math.max(0, stage - Math.sign(projected) * step));
      if (stage !== next || next === 0) flushSync(() => onStage(next));
    }
    settle(sheet, top);
  }

  return (
    <div
      ref={header}
      className={modal ? "fs-sheet-header" : "fm-summary"}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
    >
      {!modal && (
        <button
          type="button"
          className="fm-handle"
          aria-label={stage === 2 ? "Collapse details" : "Expand details"}
          aria-controls="workspace-panel"
          aria-expanded={stage === 2}
          onClick={(e) => {
            if (moved.current && e.detail !== 0) return;
            const sheet = e.currentTarget.closest(".sidebar");
            const top = sheet.getBoundingClientRect().top;
            settling.current?.cancel();
            flushSync(() => onStage(stage === 2 ? 0 : 2));
            settle(sheet, top);
          }}
        >
          <span />
        </button>
      )}
      {children}
    </div>
  );
}
