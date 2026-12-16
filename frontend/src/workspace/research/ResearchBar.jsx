import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { Bell, ChartNoAxesCombined, ChevronDown, Columns2, HardDriveDownload, X } from "lucide-react";
import { pauseAllPlayback } from "../../services/usePlayback.js";
import { useWatches } from "./watches.js";
import { prepareOffline } from "./offline.js";
import "./research.css";

const Research = lazy(() => import("./Research.jsx"));
const tabs = [
  ["analysis", "What changed?", ChartNoAxesCombined, "Change"],
  ["compare", "Compare places", Columns2, "Compare"],
  ["watch", "Watching", Bell, "Watch"],
  ["offline", "Offline", HardDriveDownload, "Offline"],
];

function ResearchDialog({ ws, tab, setTab, watches, online }) {
  const dialog = useRef(null);
  const [selection, setSelection] = useState(null);
  const close = () => setTab(null);
  useEffect(() => {
    const el = dialog.current;
    pauseAllPlayback();
    el.showModal();
    return () => el.close();
  }, []);
  const open = (view) => {
    close();
    if (tab === "analysis") ws.act.applyResult(view);
    else ws.act.showSavedFinding({ view });
  };
  return <dialog className="rs-dialog" ref={dialog} onCancel={close} aria-labelledby="rs-title" data-wide={tab === "compare"}>
    <header>
      <h2 id="rs-title">{tabs.find(([key]) => key === tab)[1]}</h2>
      <button onClick={close} aria-label="Close investigation tools"><X size={18} /></button>
    </header>
    <nav className="segmented" aria-label="Investigation tools">
      {tabs.map(([key, name, , short]) => (key !== "analysis" || ws.draft) &&
        <button key={key} aria-pressed={tab === key} aria-label={name} onClick={() => setTab(key)}>
          <span className="rs-tab-name">{name}</span><span className="rs-tab-short">{short}</span>
        </button>)}
    </nav>
    <div className="rs-body" key={tab}>
      {!online && <p className="rs-warn" role="status">Offline · Showing locally stored evidence. Updates require a connection.</p>}
      <Suspense fallback={<p>Loading tools…</p>}>
        <Research {...{ tab, ws, watches, open, online, selection, setSelection }} />
      </Suspense>
    </div>
  </dialog>;
}

/** One entry for the occasional tools. Return focus to it when the dialog closes. */
function ResearchTools({ watches, setTab }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  const id = useId();
  function close() {
    toggle.current.focus();
    setOpen(false);
  }
  return <div className="rs-tools" role="group" aria-label="More tools"
    onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    onKeyDownCapture={(e) => {
      if (open && e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    }}>
    <button ref={toggle} type="button" aria-label="Research tools"
      aria-describedby={watches.count ? `${id}-count` : undefined}
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      Research tools
      {watches.count > 0 && <b id={`${id}-count`} title="Watches with new data">
        <span className="visually-hidden">Watches with new data </span>{watches.count}
      </b>}
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    <div className="rs-tools-list" id={id} hidden={!open}>
      {tabs.slice(1).map(([key, name, Icon]) => (
        <button key={key} type="button" onClick={() => { close(); setTab(key); }}>
          <Icon size={16} aria-hidden="true" />
          {key === "watch" && watches.candidate ? "Watch this area" : name}
        </button>
      ))}
    </div>
  </div>;
}

export default function ResearchBar({ ws }) {
  const [tab, setTab] = useState(null);
  const [online, setOnline] = useState(navigator.onLine !== false);
  const [cached, setCached] = useState(false);
  useEffect(() => {
    if (!ws.active || !online || !import.meta.env.PROD) return;
    prepareOffline()?.then(() => import("./Research.jsx")).catch(() => {});
    const notice = (event) => { if (event.data?.type === "nisar-cached") setCached(true); };
    navigator.serviceWorker?.addEventListener("message", notice);
    return () => navigator.serviceWorker?.removeEventListener("message", notice);
  }, [ws.active, online]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const watches = useWatches(ws, online);
  return <>
    {(!online || cached) && <div role="status" className="rs-connection">{online ? "Cached data · Reload to refresh" : "Offline · Cached data only"}</div>}
    <div className="rs-bar" role="group" aria-label="Investigation tools">
      {ws.draft && <button type="button" onClick={() => setTab("analysis")}>
        <ChartNoAxesCombined size={16} aria-hidden="true" />
        What changed?
      </button>}
      <ResearchTools watches={watches} setTab={setTab} />
    </div>
    {tab && <ResearchDialog {...{ ws, tab, setTab, watches, online }} />}
  </>;
}
