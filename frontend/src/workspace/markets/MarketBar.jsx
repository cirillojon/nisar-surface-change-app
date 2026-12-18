import { currentItem } from "./useFollowing.js";
import { Check, Plus } from "lucide-react";
import { useLocation } from "react-router-dom";
import { DestinationMark, NavigationStrip } from "./MobileControls.jsx";
import { currentProfile, originPatch, profilePatch } from "./coverage.js";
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
  if (row.kind.startsWith("Commodity") && row.patch.commodity)
    return <CommodityMark id={row.patch.commodity} />;
  const Icon =
    {
      Event: CalendarDays,
      News: Newspaper,
      Site: MapPin,
      "Power plant": MapPin,
      Security: Landmark,
      Company: Landmark,
      Fund: Landmark,
    }[row.kind.split(" · ")[0]] || ChartNoAxesCombined;
  return <Icon size={17} aria-hidden="true" />;
}

function subjectKey(r) {
  return JSON.stringify([
    r.kind,
    r.label,
    r.patch.focus,
    r.patch.country,
    r.patch.commodity,
    r.patch.contract,
    r.patch.event,
  ]);
}

function followSubject(row, view) {
  const type = row.kind.split(" · ")[0];
  if (
    ![
      "Commodity",
      "Country",
      "Company",
      "Fund",
      "Security",
      "Macro",
      "Theme",
      "Indicator",
      "Power plant",
      "Site",
    ].includes(type)
  )
    return null;
  const { commodity, country, focus, desk } = row.patch;
  return currentItem({ id: commodity || view.id, code: country, focus, desk, model: view.model });
}

function Finder({ view, change, close, compact, watch, recent, remember }) {
  const dialog = useRef(null);
  const [term, set] = useState("");
  const [pos, move] = useState(0);
  const archive = usePilot("history", true);
  const enabled = !!archive.data && !archive.error?.disabled;
  const entries = useMemo(() => indexEntries(view, enabled), [view, enabled]);
  const query = useRef(null);
  const results = searchMarkets(entries, term);
  const saved = new Set(watch.rows.map((r) => r.item.key));
  const rows = [];
  const used = new Set();
  function add(entry, section) {
    if (!entry || used.has(subjectKey(entry))) return;
    used.add(subjectKey(entry));
    rows.push({ ...entry, section });
  }
  if (compact && !term.trim()) {
    for (const key of recent)
      add(
        entries.find((e) => subjectKey(e) === key),
        "Recent",
      );
    if (saved.size)
      for (const entry of entries) {
        if (saved.has(followSubject(entry, view)?.key)) add(entry, "Following");
      }
  }
  for (const r of results) {
    const type = r.kind.split(" · ")[0];
    add(
      r,
      !compact
        ? ""
        : !term.trim()
          ? "Explore"
          : ["Country", "Site", "Power plant"].includes(type)
            ? "Places"
            : ["Event", "News", "Indicator", "Theme", "Study", "Supply chain"].includes(type)
              ? "Activity & reporting"
              : "Markets",
    );
  }
  // Keep the best hit first and its peers together.
  if (compact && term.trim()) {
    const sections = [...new Set(rows.map((r) => r.section))];
    rows.sort((a, b) => sections.indexOf(a.section) - sections.indexOf(b.section));
  }
  // A changing keyboard height must not push the active result out of reach.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!compact || !viewport) return;
    const fit = () => {
      const style = dialog.current.style;
      style.setProperty("--fm-height", viewport.height + "px");
      style.setProperty("--fm-offset", viewport.offsetTop + "px");
      dialog.current.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [compact]);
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
      remember(subjectKey(rows[i]));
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
            ref={query}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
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
          {compact && term && (
            <button
              aria-label="Clear search"
              onClick={() => {
                set("");
                move(0);
                query.current.focus();
                document.getElementById("mr-hits").scrollTop = 0;
              }}
            >
              <X size={15} />
            </button>
          )}
          <button aria-label="Close search" onClick={close}>
            {compact ? "Done" : <X size={18} />}
          </button>
        </header>
        <div id="mr-hits" role="listbox" aria-label="Search results">
          {rows.map((r, i) => {
            const item = compact && followSubject(r, view);
            const following = item && saved.has(item.key);
            return (
              <div role="presentation" key={subjectKey(r)}>
                {r.section && rows[i - 1]?.section !== r.section && (
                  <div className="fm-section">{r.section}</div>
                )}
                <div className="fm-result" role="presentation">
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
                  {item && (
                    <button
                      className="fm-quick"
                      type="button"
                      aria-label={(following ? "Unfollow " : "Follow ") + r.label}
                      aria-pressed={following}
                      onClick={() => watch.toggle(item)}
                    >
                      {following ? <Check size={17} /> : <Plus size={17} />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {watch.error && <p role="alert">Saved for this session only.</p>}
        {!rows.length && (
          <p role="status">
            {view.deskPending ? "Loading…" : "No matches. Try a ticker, country or commodity."}
          </p>
        )}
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
  panelAction,
  compact,
  phone,
  watch,
  panelOpen,
}) {
  const [recent, setRecent] = useState([]);
  const remember = (key) => setRecent((prev) => [key, ...prev.filter((k) => k !== key)].slice(0, 4));
  const dismiss = useCallback(() => onSearch(false), [onSearch]);
  const options = {
    map: "Map",
    briefing: "Briefing",
    ...(phone && { panel: "Panel" }),
    research: "Research",
    ...(phone && { following: "Following" }),
  };
  const location = useLocation();
  const lastVisit = useRef({});
  const following =
    view.space === "research" &&
    (view.params.get("studyMode") === "following" || (view.desk === "following" && !view.focus));
  const current = phone && following ? "following" : view.space;
  useLayoutEffect(() => {
    if (!phone) return;
    lastVisit.current[current] = { search: view.params.toString(), key: location.key };
  }, [current, phone, location, view.params]);
  const searchKey = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";
  const switchTo = (key) => {
    // A study can open Following in one orientation and return in another.
    const parent = view.parent?.label.toLowerCase();
    if (following && key === "research" && parent === key) return view.parent.go();
    if (phone) {
      if (key === current && panelOpen) return togglePanel();
      if (key !== current && parent === key) return view.parent.go();
      if (key !== current && key !== "following" && lastVisit.current[key])
        return change({ space: key }, false, null, lastVisit.current[key]);
      if (key === "following") {
        if (following) return document.querySelector(".mr-studio")?.scrollTo({ top: 0 });
        return change({ ...researchHome, studyMode: "following", commodity: null }, false, current);
      }
      if (key === "research" && following) return change(researchHome);
      if (key === "briefing" && view.space !== "briefing")
        return change({ ...researchHome, space: "briefing", studyMode: null, brief: "all" });
    }
    if (key === "research") {
      if (view.origin) return change(profilePatch(view.origin.key));
      if (view.home) return document.querySelector(".mr-studio")?.scrollTo({ top: 0 });
      // Preserve linked studies on a round trip through the map.
      if (view.space === "map" && ["vs", "inspect", "studyMode"].some((k) => view.params.has(k)))
        return change({ space: "research" });
      if (view.space === "research" && view.backToResearch) return view.backToResearch();
      return change(researchHome);
    }
    const profile = currentProfile(view);
    if (view.origin || (profile && !profile.core)) {
      if (key === "map" && profile?.links.length) return change(originPatch(profile.links[0]));
      if (view.origin && key === "map") return;
      return change({
        ...researchHome,
        studyMode: null,
        commodity: null,
        space: key === "map" ? null : key,
        brief: key === "briefing" ? "all" : null,
      });
    }
    if (view.homeOrigin?.space === key) return view.homeOrigin.go();
    if (view.space !== key)
      change({
        space: key === "map" ? null : key,
        ...(key === "map" && following && { desk: null, studyMode: null }),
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
      <NavigationStrip className="mr-destinations">
        {Object.entries(options).map(([k, label]) =>
          k === "panel" ? (
            panelAction
          ) : (
            <button className="mr-label" key={k} aria-pressed={current === k} onClick={() => switchTo(k)}>
              {phone && <DestinationMark name={k} />}
              {label}
              {k === "following" && watch.unread > 0 && (
                <i className="fm-unread" aria-label={watch.unread + " updated"} />
              )}
            </button>
          ),
        )}
      </NavigationStrip>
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
      {searching && (
        <Finder
          {...{ watch, recent, remember }}
          view={view}
          change={change}
          compact={compact}
          close={dismiss}
        />
      )}
    </nav>
  );
}
