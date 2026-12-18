import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { MODES } from "../navigation.js";
import wordmark from "./FISARWORDMARKWHITE.svg";

export default function FisarMenu({ siteMenu, findingsCount, onHome, children }) {
  const { state } = useLocation();
  const root = useRef(null);
  const home = useRef(null);
  const trigger = useRef(null);
  const timer = useRef(null);
  // Hover previews the destinations. The separate disclosure also works by touch.
  const [open, setOpen] = useState(null);
  const close = () => {
    clearTimeout(timer.current);
    setOpen(null);
  };
  useEffect(() => {
    if (state?.focusTab === "markets") home.current?.focus({ preventScroll: true });
    return () => clearTimeout(timer.current);
  }, [state?.focusTab]);
  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      if (!root.current.contains(event.target)) close();
    };
    const escape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
      if (root.current.contains(document.activeElement)) trigger.current.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  function keys(event) {
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    setOpen("pinned");
    const items = Array.from(root.current.querySelectorAll(".mr-product-menu :is(a,button)"));
    const index = items.indexOf(event.target);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const item = items.at(index < 0 ? (step === 1 ? 0 : -1) : (index + step) % items.length);
    requestAnimationFrame(() => item?.focus());
  }
  return (
    <div
      ref={root}
      className="mr-workspace-switch"
      onKeyDownCapture={keys}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onPointerEnter={(e) => {
        clearTimeout(timer.current);
        if (e.pointerType === "mouse") setOpen((current) => current || "hover");
      }}
      onPointerLeave={() => {
        timer.current = setTimeout(() => setOpen((current) => (current === "hover" ? null : current)), 160);
      }}
    >
      <Link
        ref={home}
        id="mode-markets"
        className="pf-brand"
        to="?mode=markets&commodity=sugar"
        state={{ study: state?.study, studyMode: state?.studyMode }}
        aria-label="FISAR home"
        onClick={(event) => {
          close();
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onHome();
        }}
      >
        <img src={wordmark} width={92} height={15} alt="FISAR" />
      </Link>
      <button
        ref={trigger}
        className="mr-menu-trigger"
        aria-label="FISAR menu"
        aria-controls="mr-product-menu"
        aria-expanded={!!open}
        onClick={() => (open === "pinned" ? close() : setOpen("pinned"))}
      >
        <ChevronDown size={15} strokeWidth={1.65} aria-hidden="true" />
      </button>
      <div
        id="mr-product-menu"
        className="mr-product-menu"
        data-open={open || undefined}
        inert={!open}
        onClickCapture={(event) => {
          if (!event.target.closest("button,a")) return;
          if (event.target.closest("button")) trigger.current.focus({ preventScroll: true });
          close();
        }}
      >
        <nav aria-label="Workspace mode">
          {MODES.map(({ id, label }) => (
            <Link
              key={id}
              to={state?.studyMode === id && state.study?.startsWith("?") ? state.study : "?mode=" + id}
              state={{ focusTab: id }}
            >
              {label}
              {id === "mine" && findingsCount > 0 && <small>{findingsCount}</small>}
            </Link>
          ))}
          {children}
        </nav>
        {siteMenu}
      </div>
    </div>
  );
}
