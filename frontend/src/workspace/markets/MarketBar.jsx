import { usePilot } from "./usePilot.js";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { modalOpen } from "../../services/keys.js";
import {
  CalendarDays,
  Cpu,
  Ship,
  Pickaxe,
  Unplug,
  ShoppingBasket,
  Wheat,
  Zap,
  Gem,
  ChartNoAxesCombined,
  Landmark,
  MapPin,
  Newspaper,
  Search,
  X,
} from "lucide-react";
import { researchHome, indexEntries, searchMarkets } from "./research.js";
import { CommodityMark, CountryFlag } from "./MarketSummary.jsx";

const themeIcons = {
  china: [Wheat, "var(--warning)"],
  copper: [Pickaxe, "var(--error)"],
  europe: [Unplug, "var(--accent)"],
  food: [ShoppingBasket, "var(--positive)"],
  minerals: [Gem, "var(--mk-iris)"],
  chips: [Cpu, "var(--accent)"],
  power: [Zap, "var(--warning)"],
  shipping: [Ship, "var(--positive)"],
};

function ResultIcon({ row }) {
  const theme = row.kind.startsWith("Theme") && themeIcons[row.patch.focus];
  if (theme) {
    const [Glyph, color] = theme;
    return <Glyph size={18} color={color} aria-hidden="true" />;
  }
  if (row.patch.country) return <CountryFlag code={row.patch.country} />;
  if (row.kind.startsWith("Commodity")) return <CommodityMark id={row.patch.commodity} />;
  const Icon =
    {
      Event: CalendarDays,
      News: Newspaper,
      Site: MapPin,
      "Power plant": MapPin,
      Security: Landmark,
      Fund: Landmark,
    }[row.kind.split(" · ")[0]] || ChartNoAxesCombined;
  return <Icon size={17} aria-hidden="true" />;
}

function Finder({ view, change, close, compact }) {
  const dialog = useRef(null);
  const [term, set] = useState("");
  const [pos, move] = useState(0);
  const archive = usePilot("history", true);
  const enabled = !!archive.data && !archive.error?.disabled;
  const entries = useMemo(() => indexEntries(view, enabled), [view, enabled]);
  const rows = searchMarkets(entries, term);
  // Close before the dialog unmounts so the browser can restore focus.
  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    const outside = (e) => {
      if (e.target === el) close();
    };
    el.addEventListener("click", outside);
    return () => {
      el.removeEventListener("click", outside);
      el.close();
    };
  }, [close]);
  const select = (i) => {
    if (rows[i]) {
      close();
      change(rows[i].patch);
    }
  };
  function keys(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      select(pos);
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(e.key) || !rows.length) return;
    e.preventDefault();
    const i = (pos + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
    move(i);
    document.getElementById("mr-hit-" + i)?.scrollIntoView({ block: "nearest" });
  }
  return (
    <dialog className="mr-finder" ref={dialog} onCancel={close} aria-label="Search markets">
      <div>
        <header>
          <Search size={17} />
          <input
            type="text"
            aria-label="Search all markets"
            placeholder={compact ? "Search markets…" : "Markets, places, events, companies…"}
            value={term}
            role="combobox"
            aria-controls="mr-hits"
            aria-expanded="true"
            aria-activedescendant={rows.length ? "mr-hit-" + pos : undefined}
            onKeyDown={keys}
            onChange={(e) => {
              move(0);
              set(e.target.value);
              document.getElementById("mr-hits").scrollTop = 0;
            }}
          />
          <button aria-label="Close search" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <div id="mr-hits" role="listbox" aria-label="Search results">
          {rows.map((r, i) => (
            <button
              role="option"
              aria-selected={i === pos}
              id={"mr-hit-" + i}
              key={r.kind + r.label + i}
              tabIndex={-1}
              onClick={() => select(i)}
            >
              <span className="mr-hit-icon" aria-hidden="true">
                <ResultIcon row={r} />
              </span>
              <span>{r.label}</span>
              <small>{r.kind}</small>
            </button>
          ))}
        </div>
        {!rows.length && <p role="status">{view.deskPending ? "Loading…" : "No matches"}</p>}
      </div>
    </dialog>
  );
}

export default function MarketBar({
  children,
  view,
  change,
  active,
  onSearch,
  searching,
  togglePanel,
  compact,
  panelOpen,
}) {
  const dismiss = useCallback(() => onSearch(false), [onSearch]);
  const options = { map: "Map", briefing: "Briefing", research: "Research" };
  const searchKey = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";
  const switchTo = (key) => {
    if (key === "research") {
      if (view.home) return document.querySelector(".mr-studio")?.scrollTo({ top: 0 });
      // Preserve linked studies on a round trip through the map.
      if (view.space === "map" && ["vs", "inspect", "studyMode"].some((k) => view.params.has(k)))
        return change({ space: "research" });
      if (view.space === "research" && view.backToResearch) return view.backToResearch();
      return change(researchHome);
    }
    if (view.homeOrigin?.space === key) return view.homeOrigin.go();
    if (view.space !== key)
      change({
        space: key === "map" ? null : key,
        ...(key === "map" && view.desk === "following" && { desk: null, studyMode: null }),
        ...(view.home && { studyMode: null, sub: null, group: null, filter: null, order: null }),
      });
    else if (compact && panelOpen) togglePanel();
  };
  useEffect(() => {
    function key(e) {
      if (!active || e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      if (
        !searching &&
        (modalOpen() || document.querySelector("#workspace-panel[aria-modal=true]:not([hidden])"))
      )
        return;
      // Handle the workspace shortcut before the global documentation shortcut.
      e.preventDefault();
      if (!e.repeat) onSearch(!searching);
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [active, onSearch, searching]);
  return (
    <nav className="mr-nav" aria-label="Market views">
      <div className="mr-destinations">
        {Object.entries(options).map(([k, label]) => (
          <button className="mr-label" key={k} aria-pressed={view.space === k} onClick={() => switchTo(k)}>
            {label}
          </button>
        ))}
      </div>
      <div className="mr-end">
        <div className="mr-utilities">
          <button
            title={"Search markets · " + searchKey}
            aria-label="Search markets"
            onClick={() => onSearch(true)}
          >
            <Search size={17} />
            <span className="mr-search-hint">
              Search <kbd>{searchKey}</kbd>
            </span>
          </button>
        </div>
        {children}
      </div>
      {searching && <Finder view={view} change={change} compact={compact} close={dismiss} />}
    </nav>
  );
}
