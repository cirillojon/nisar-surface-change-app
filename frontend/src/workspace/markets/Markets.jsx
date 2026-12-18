import {
  catalog,
  geography,
  underlying,
  originPatch,
  currentProfile,
  groups,
  profilePatch,
  universe,
  isAdditional,
} from "./coverage.js";
import OriginPanel from "./OriginPanel.jsx";
import { usePilot } from "./usePilot.js";
import { isResearchHome, route, contractRoute, matching, perps, seriesFor } from "./research.js";
import { PanelContext } from "./useDesk.js";
import { buildDesk, deskView, desks, instruments, macro } from "./deskModel.js";
import { currentItem, useFollowing, useFollowingState } from "./useFollowing.js";
import { FeedContext, useMarketFeeds, useBenchmark } from "./useMarketFeeds.js";
import { extraLenses } from "./measures.js";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Globe2, Info, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import ErrorBoundary from "../../components/ErrorBoundary.jsx";
import SidebarResizer from "../../components/SidebarResizer.jsx";
import { applyMarketPatch } from "./marketNavigation.js";
import StudioSidebar from "./StudioSidebar.jsx";
import { sitesQuery, siteQuery } from "../../services/queries.js";
import { useNotebook } from "../../services/notebook.js";
import FisarMenu from "./FisarMenu.jsx";
import MapViewToggle from "../components/MapViewToggle.jsx";
import {
  areas,
  dateLabel,
  eventCommodity,
  layers,
  markets,
  marketView,
  nearestDay,
  regionalLayer,
  quoteTiming,
} from "./model.js";
import SaveMarket from "./SaveMarket.jsx";
import MarketSelect from "./MarketSelect.jsx";
import MarketPanel from "./MarketPanel.jsx";
import MarketTimeline from "./MarketTimeline.jsx";
import MarketMap from "./MarketMap.jsx";
import { MarketSummary, MapKey } from "./MarketSummary.jsx";
import { contextView, lensPatch, lenses, subject } from "./intelligence.js";
import { validCamera } from "../investigation.js";
import "./markets.css";
import "./intelligence.css";
import "./research.css";
import "./markets-header.css";
import "./sidebar.css";
import "./studio-sidebar.css";
import { DestinationMark, SheetHeader } from "./MobileControls.jsx";
import "./mobile.css";
import MarketBar from "./MarketBar.jsx";
const Studio = lazy(() => import("./Studio.jsx"));
const commodityOptions = Object.entries(markets).map(([key, [label]]) => (
  <option key={key} value={key}>
    {label}
  </option>
));

function useMarketNavigation(active, searching, sideMode) {
  const feed = useMarketFeeds(active);
  const location = useLocation();
  const navigate = useNavigate();
  const params = useMemo(() => {
    const next = new URLSearchParams(location.search);
    const subject = next.get("commodity");
    if (isAdditional(subject)) {
      if (next.get("space") === "research" || catalog[subject].group !== "commodities") {
        applyMarketPatch(next, { ...profilePatch(subject, next.get("sub")), vs: next.get("vs") });
      } else if (!next.has("space")) applyMarketPatch(next, originPatch(subject, next.get("country")));
    }
    if (next.get("desk") === "following" && !next.get("focus") && !next.has("space"))
      next.set("space", "research");
    const coin = next.get("contract");
    if (Object.hasOwn(perps, coin) && ["perp", "weekend"].includes(next.get("studyMode"))) {
      const patch = contractRoute(coin);
      for (const key of [
        "commodity",
        "desk",
        "focus",
        "country",
        "event",
        "date",
        "lens",
        "point",
        "browse",
        "layer",
      ]) {
        if (key in patch) {
          if (patch[key]) next.set(key, patch[key]);
          else next.delete(key);
        }
      }
    }
    return next;
  }, [location.search]);
  const following = useFollowing();
  const space = ["briefing", "research"].includes(params.get("space")) ? params.get("space") : "map";
  const home = isResearchHome(params);
  const needsDesk =
    (sideMode !== "details" && sideMode !== "world") ||
    searching ||
    params.get("lens") === "ports" ||
    space !== "map" ||
    Object.hasOwn(desks, params.get("desk")) ||
    following.items.length > 0;
  const desk = useMarketFeeds(active && needsDesk, "desk");
  const requested = catalog[params.get("origin")];
  const origin =
    space === "map" && requested?.group === "commodities" && !requested.core && !params.get("event")
      ? requested
      : null;
  const coverage = useMarketFeeds(
    active && (space === "research" || !!origin || !!following.items.length),
    "universe",
  );
  const feedDoc = useMemo(
    () => ({
      data: { ...feed.data?.data, ...desk.data?.data, ...coverage.data?.data },
      sources: { ...feed.data?.sources, ...desk.data?.sources, ...coverage.data?.sources },
    }),
    [feed.data, desk.data, coverage.data],
  );
  const today = new Date().toISOString().slice(0, 10);
  const model = useMemo(() => buildDesk(feedDoc.data, today), [feedDoc, today]);
  const view = useMemo(
    () => ({
      ...deskView(contextView(marketView(params), params, feedDoc), params, model),
      model,
      origin,
      space,
      home,
      followOrigin: location.state?.followOrigin,
      backToResearch: location.state?.researchDepth ? () => navigate(-location.state.researchDepth) : null,
      homeOrigin:
        home && location.state?.homeOrigin
          ? { space: location.state.homeOrigin, go: () => navigate(-1) }
          : null,
      params,
      pending: feed.isPending,
      feedError: feed.isError || !!feed.data?.fallback,
      coverageFallback: !!coverage.data?.fallback || coverage.isError,
      coveragePending: coverage.isPending,
      deskPending: desk.isPending,
      deskError: desk.isError || !!desk.data?.fallback,
      // Only a drill-down opened here can use history Back. Shared links have no parent.
      parent: location.state?.marketParent
        ? { label: location.state.marketParent.label, go: () => navigate(-1) }
        : null,
    }),
    [
      space,
      home,
      origin,
      params,
      feedDoc,
      model,
      feed.isPending,
      feed.isError,
      feed.data?.fallback,
      coverage.isPending,
      coverage.isError,
      coverage.data?.fallback,
      desk.isPending,
      desk.isError,
      desk.data?.fallback,
      location.state,
      navigate,
    ],
  );
  const frame = params.get("cam");
  const camera = useMemo(() => {
    const values = frame?.split(",").map(Number);
    return validCamera(values, view.globe ? "3d" : "2d") ? values : null;
  }, [frame, view.globe]);
  const change = useCallback(
    (patch, replace = false, parent, resume) => {
      if (resume) {
        navigate("?" + resume.search, { state: { resumeKey: resume.key }, preventScrollReset: true });
        return;
      }
      // BrowserRouter writes history before React commits. Fast consecutive edits
      // must include the previous edit even if this callback still has the old view.
      if (patch.contract && ["perp", "weekend"].includes(patch.studyMode)) {
        patch = { ...contractRoute(patch.contract, patch.studyMode), ...patch };
      }
      const latest = new URLSearchParams(window.location.search);
      const next =
        latest.get("mode") === "markets" && window.location.search !== location.search
          ? latest
          : new URLSearchParams(params);
      applyMarketPatch(next, patch);
      const state = replace
        ? location.state
        : {
            ...location.state,
            resumeKey: undefined,
            followOrigin:
              patch.studyMode === "following" &&
              !home &&
              !["perp", "weekend", "following"].includes(params.get("studyMode"))
                ? currentItem(view)
                : undefined,
            homeOrigin: isResearchHome(next) && space !== "research" ? space : undefined,
            // Count only consecutive study pushes. Replacing a date or filter adds no history entry.
            researchDepth:
              next.get("space") === "research" &&
              !isResearchHome(next) &&
              (home || location.state?.researchDepth)
                ? home
                  ? 1
                  : location.state.researchDepth + 1
                : undefined,
            marketParent: parent ? { label: parent } : undefined,
          };
      navigate("?" + next, { replace, state, preventScrollReset: true });
    },
    [params, home, space, location.state, location.search, navigate, view],
  );
  return { view, change, camera, following };
}

function usePassWater({ layer, frame, day }) {
  const slug = layer === "radar" ? frame.items[day].split("/")[0] : null;
  const sites = useQuery({ ...sitesQuery(), enabled: !!slug });
  const siteId = slug ? sites.data?.find((s) => s.slug === slug)?.id : null;
  const site = useQuery(siteQuery(siteId ?? null));
  return site.data?.observations?.find((o) => o.metric === "water_pct" && o.observed_on === day)?.value;
}

function RegionKey({ id, sourceFor }) {
  const regional = regionalLayer(id);
  const [source, href, year] = sourceFor(id);
  const [label, url, description] = !regional
    ? [source, href, "Amber marks the selected country. Production is reported as a national total."]
    : id === "oil"
      ? [
          "GEM · Mar 2026",
          "https://globalenergymonitor.org/projects/global-oil-gas-extraction-tracker/",
          "Amber marks operating fields reporting oil production.",
        ]
      : [
          "MapSPAM 2020",
          "https://doi.org/10.7910/DVN/SWPENT",
          "Brighter amber shows more estimated crop area per grid cell across borders.",
        ];
  return (
    <details
      className="mk-region-key"
      onKeyDownCapture={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary").focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
    >
      <summary>
        {regional || markets[id][3] + " · " + year}
        <Info size={14} aria-hidden="true" />
      </summary>
      <div>
        {description}
        <a href={url} target="_blank" rel="noreferrer">
          {label} <ExternalLink size={12} aria-hidden="true" />
        </a>
      </div>
    </details>
  );
}

function MapTools({ view, change, explore, failed, goWorld, setStatus, phone }) {
  const { id, event, code, layer, day, views, panel, allEvents } = view;
  const additional = extraLenses(id);
  const LayerPicker = phone ? MarketSelect : "select";
  const options = event ? {} : lenses(id, view.records);
  const selection = view.lens || (!code && panel === "events" ? "events" : "production");
  const deskLabel = view.focus === "journey" ? "Soy route" : desks[view.desk];
  const caption = selection === "desk" ? deskLabel : options[selection];
  const { sourceFor } = view.production;
  const legend = event
    ? {
        fires: "VIIRS · Red marks thermal detections",
        visible: "VIIRS · True color",
        s1: "Radar composite",
        s2: "Visible light",
        landsat: "Visible light",
        radar: "Dark areas can indicate calm water",
      }[layer]
    : panel === "events" && !code
      ? allEvents
        ? "All commodities"
        : markets[id][0] + " events"
      : markets[id][3] + " · " + sourceFor(id)[2];
  return (
    <div className="mk-tools">
      <div className="mk-navigation">
        {(event || code || view.lens) && (
          <button
            className="mk-world"
            title="Back to world production"
            aria-label="World production"
            onClick={() => (view.desk ? explore(lensPatch(null)) : goWorld(id))}
          >
            <Globe2 size={16} />
            <span>World</span>
          </button>
        )}
        <MapViewToggle
          view={view.globe ? "3d" : "2d"}
          globeUnavailable={failed}
          onChange={(v) => change({ view: v }, true)}
        />
      </div>
      <div className="mk-map-key">
        {event && (
          <div className="mk-layer">
            <select
              key={event.id}
              value={layer}
              aria-label="Observation layer"
              onChange={(e) => {
                const next = e.target.value;
                change({ layer: next, date: nearestDay(Object.keys(views[next].items), day) }, true);
              }}
            >
              {Object.entries(views).map(([key, series]) => {
                const dates = Object.keys(series.items);
                const closest = nearestDay(dates, day);
                return (
                  <option key={key} value={key}>
                    {layers[key][0]} · {dates.length} {dates.length === 1 ? "image" : "images"} ·{" "}
                    {dateLabel(closest, false)}
                  </option>
                );
              })}
            </select>
            <span aria-hidden="true">{layers[layer][0]}</span>
          </div>
        )}
        <div className="mk-legend">
          {!event ? (
            <div className="mi-layer-control">
              <LayerPicker
                {...(phone ? { caption } : {})}
                aria-label="Market map"
                value={selection}
                onChange={(e) => explore(lensPatch(e.target.value))}
              >
                {view.lens === "desk" && <option value="desk">{deskLabel}</option>}
                {Object.entries(options)
                  .filter(([key]) => !additional[key])
                  .map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                <optgroup label="Market data">
                  {Object.entries(additional).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </optgroup>
              </LayerPicker>
              {code && !view.lens ? (
                <RegionKey sourceFor={sourceFor} id={id} key={id} />
              ) : (
                <small>
                  {view.extra?.hint ||
                    (view.lens
                      ? view.buyer
                        ? "Schematic link"
                        : view.lens === "ports"
                          ? "All cargo · 14d"
                          : view.lens === "conditions"
                            ? "Rain · 30d"
                            : view.lens === "trade"
                              ? "Export value"
                              : "USDA · volume"
                      : legend)}
                </small>
              )}
            </div>
          ) : legend ? (
            <small>{legend}</small>
          ) : (
            <MapKey layer={layer} />
          )}
        </div>
      </div>
      <div ref={setStatus} className="mk-scale" />
    </div>
  );
}

const tablet = "(max-width: 960px)";
const mobile = "(max-width: 760px)";
const phoneLayout = "(max-width: 760px) and (orientation: portrait), (max-width: 539px)";
export default function Markets({ siteMenu, active }) {
  const [searching, setSearching] = useState(false);
  const [sideMode, setSideMode] = useState("details");
  const { view, change: navigate, camera, following } = useMarketNavigation(active, searching, sideMode);
  const studio = view.space !== "map";
  const watch = useFollowingState(following, view);
  const { id, code, event, layer, panel } = view;
  const [compact, setCompact] = useState(() => window.matchMedia(mobile).matches);
  const [phone, setPhone] = useState(() => matchMedia(phoneLayout).matches);
  const [reading, setReading] = useState(false);
  const [narrow, setNarrow] = useState(() => window.matchMedia(tablet).matches);
  const sheet = studio && (narrow || window.innerHeight <= 510);
  const [host, setHost] = useState(null);
  const linked = sideMode === "details";
  const [panelOpen, setPanelOpen] = useState(!compact && !sheet && window.innerHeight > 510);
  const derivative = view.space === "research" && ["perp", "weekend"].includes(view.params.get("studyMode"));
  const profile = currentProfile(view);
  const instrument =
    view.space === "research" &&
    !derivative &&
    view.params.get("studyMode") !== "following" &&
    !view.home &&
    (isAdditional(view.focus) || Object.hasOwn(instruments, view.focus) || Object.hasOwn(macro, view.focus));
  const allMarkets =
    view.home ||
    (view.space === "research" &&
      !instrument &&
      !view.params.has("commodity") &&
      ["table", "following"].includes(view.params.get("studyMode")));
  const archive = usePilot("history", active && derivative);
  const weekend = view.params.get("studyMode") === "weekend";
  const choices = Object.keys(perps).filter((k) => !weekend || archive.data?.[k]?.weeks?.length);
  const selectedContract = view.params.get("contract");
  const contract = Object.hasOwn(perps, selectedContract)
    ? selectedContract
    : matching(seriesFor(view.focus, view.records) ? view.focus : id);
  const sheetRef = useRef(null);
  const frameRef = useRef(null);
  const [plotChoice, setPlotChoice] = useState(null);
  const [plotFits, setPlotFits] = useState(() => window.innerHeight > 510);
  const mapSheet = phone && !studio && !view.origin;
  // Measure the space shared by the map and the timeline, regardless of plot state.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame || plotChoice !== null) return;
    const dock = mapSheet && frame.closest(".app-body").querySelector(".mr-destinations");
    const measure = () => {
      const narrowGlobe = view.globe && frame.clientWidth < 540;
      const height = dock
        ? dock.getBoundingClientRect().top - frame.getBoundingClientRect().top
        : frame.clientHeight;
      setPlotFits(window.innerHeight > 510 && height >= (narrowGlobe ? 640 : 395));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [studio, view.globe, plotChoice, mapSheet]);
  const overview = phone && !event && !code && !view.lens && !view.desk && panel === "overview";
  const plotOpen =
    plotChoice ?? (plotFits && (!overview || view.params.has("range") || view.params.has("date")));
  const [cluster, setCluster] = useState(null);
  const scope = id + "/" + view.allEvents;
  const [highlight, setHighlight] = useState(null);
  const [cameraHost, setCameraHost] = useState(null);
  const water = usePassWater(view);
  const panelRef = useRef(null);
  const summaryRef = useRef(null);
  const desktopPanel = useRef(true);
  const panelOrigin = useRef(null);
  useEffect(() => {
    const media = window.matchMedia(mobile);
    const mid = window.matchMedia(tablet);
    const portrait = window.matchMedia(phoneLayout);
    const orient = () => {
      setPhone(portrait.matches);
      setReading(false);
    };
    portrait.addEventListener("change", orient);
    const resize = () => {
      setCompact(media.matches);
      setNarrow(mid.matches);
      setPanelOpen(
        !media.matches && !(studio && mid.matches) && window.innerHeight > 510 && desktopPanel.current,
      );
    };
    const short = window.matchMedia("(max-height: 510px)");
    resize();
    media.addEventListener("change", resize);
    mid.addEventListener("change", resize);
    short.addEventListener("change", resize);
    return () => {
      portrait.removeEventListener("change", orient);
      media.removeEventListener("change", resize);
      mid.removeEventListener("change", resize);
      short.removeEventListener("change", resize);
    };
  }, [studio]);
  const showPanel = (show, origin) => {
    if (origin) panelOrigin.current = origin.current;
    else if (show && !panelOpen) panelOrigin.current = document.activeElement;
    setReading(Boolean(show && phone && event));
    setPanelOpen(show);
    if (!compact && !sheet) desktopPanel.current = show;
    if (!show) {
      setHighlight(null);
      setCluster(null);
    }
    requestAnimationFrame(() => {
      if (show) {
        if (sheet) sheetRef.current?.focus();
        return;
      }
      (panelOrigin.current?.isConnected ? panelOrigin.current : panelRef.current)?.focus({
        preventScroll: true,
      });
    });
  };
  useEffect(() => {
    if (!panelOpen || searching || (!compact && !studio)) return;
    const escape = (e) => {
      // The picker owns Escape and Tab until its options close.
      if (
        e.target instanceof HTMLOptionElement ||
        (e.target instanceof HTMLSelectElement &&
          CSS.supports("selector(select:open)") &&
          e.target.matches(":open"))
      )
        return;
      if (sheet && e.key === "Tab" && !document.querySelector("dialog[open]")) {
        const nodes = [
          ...document
            .getElementById("workspace-panel")
            .querySelectorAll(
              "button:enabled, summary, input:enabled, select:enabled, a[href], [tabindex='0']",
            ),
        ].filter(
          (el) =>
            el.tabIndex >= 0 &&
            !el.closest("[inert], details:not([open]) > :not(summary)") &&
            el.getClientRects().length,
        );
        const first = nodes[0],
          last = nodes.at(-1);
        if (
          (e.shiftKey && document.activeElement === first) ||
          (!e.shiftKey && document.activeElement === last)
        ) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      setPanelOpen(false);
      if (!compact && !sheet) desktopPanel.current = false;
      setCluster(null);
      requestAnimationFrame(() =>
        (panelOrigin.current?.isConnected ? panelOrigin.current : panelRef.current)?.focus({
          preventScroll: true,
        }),
      );
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [panelOpen, compact, searching, sheet, studio, view.space]);
  const change = (patch, replace = false, parent, resume) => {
    // Browsing the current sheet should leave its height under the user’s control.
    setCluster(null);
    setHighlight(null);
    if (
      (compact || sheet) &&
      ("space" in patch ||
        (studio && ("group" in patch || "focus" in patch || "studyMode" in patch || "commodity" in patch)))
    ) {
      setReading(false);
      setPanelOpen(false);
      if (sheet && panelOpen)
        requestAnimationFrame(() => document.getElementById("mr-heading")?.focus({ preventScroll: true }));
    }
    navigate(patch, replace, parent, resume);
  };
  const [failed, setFailed] = useState(false);
  const [fit, setFit] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [status, setStatus] = useState(null);
  const notebook = useNotebook();
  const query = useBenchmark(id, active && !allMarkets && !instrument && !view.origin);
  const title =
    view.origin?.name ||
    (profile
      ? profile.name
      : view.desk
        ? view.panelTitle
        : view.lens
          ? subject(view)[0]
          : event
            ? event.title + (panelOpen ? "" : " · " + event.place)
            : code
              ? areas[code].name
              : panel === "events"
                ? view.allEvents
                  ? "World events"
                  : markets[id][0] + " events"
                : "World production");
  const again = useCallback(() => {
    if (camera) navigate({ cam: null }, true);
    setFit((n) => n + 1);
  }, [camera, navigate]);
  const onCamera = useCallback((frame) => navigate({ cam: frame.join(",") }, true), [navigate]);
  const explore = (patch) => {
    if (compact) setPanelOpen(false);
    else if (window.innerHeight > 510) {
      setPanelOpen(true);
      desktopPanel.current = true;
    }
    change(studio ? { ...patch, space: null } : patch);
  };
  const goWorld = (key) => {
    if (studio) {
      change({
        ...lensPatch(null),
        commodity: key,
        ...(view.space === "research" &&
          view.params.get("studyMode") === "curve" &&
          view.records.strips?.[key]?.curve?.length && { studyMode: "curve" }),
        ...(view.space === "briefing" &&
          view.params.get("briefView") === "reports" && { briefView: "reports" }),
      });
      return;
    }
    if (view.desk && view.desk === "markets" && (!view.focus || view.focus === "curves")) {
      change({ ...lensPatch(null), commodity: key, desk: "markets", focus: view.focus });
      return;
    }
    setFit((n) => n + 1);
    if (compact) setPanelOpen(false);
    change({
      commodity: key,
      event: null,
      date: null,
      country: null,
      layer: null,
      browse: null,
      scope: null,
    });
  };
  const open = (e, date) => {
    if (!studio) setPanelOpen(!compact && window.innerHeight > 510);
    change({
      commodity: eventCommodity(e, id),
      event: e.id,
      date,
      browse: null,
      country: null,
      layer: e === event ? layer : null,
    });
  };
  const locate = (country, commodity = id) => {
    setPanelOpen(!compact && window.innerHeight > 510);
    change({ commodity, country, event: null, date: null, layer: null, browse: null, scope: null });
  };
  const unavailable = useCallback(() => setFailed(true), []);
  const singleDay = view.days?.length === 1 ? view.day : null;
  const onDate = useCallback(
    (d) => navigate(singleDay ? { date: singleDay, quote: d } : { date: d }, true),
    [navigate, singleDay],
  );
  const resetHome = () => {
    setSideMode("details");
    setCluster(null);
    setHighlight(null);
    setFit((n) => n + 1);
    setPlotChoice(null);
    desktopPanel.current = true;
    setPanelOpen(!compact && window.innerHeight > 510);
  };
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 3000);
    return () => clearTimeout(timer);
  }, [feedback]);
  const panelLabel = panelOpen ? "Hide panel" : studio ? "Details" : "Show markets";
  const globalBrief = phone && view.space === "briefing" && view.params.get("brief") !== "market";
  const contractPicker = derivative && !archive.error?.disabled && choices.length > 0;
  const pickerLabel = contractPicker
    ? weekend
      ? "Weekend market"
      : "Perpetual contract"
    : instrument
      ? "Research subject"
      : "Commodity";
  const panelSubject = view.home
    ? linked
      ? "Market groups"
      : "Market research"
    : view.space === "briefing"
      ? (view.params.get("brief") === "market"
          ? markets[id][0]
          : view.params.get("brief") === "saved"
            ? "Following"
            : "Global") + (view.params.get("briefView") === "reports" ? " reporting" : " briefing")
      : profile
        ? profile.name
        : derivative
          ? perps[contract]?.[0] || "Contracts"
          : view.params.get("studyMode") === "table"
            ? "Market data"
            : view.params.get("studyMode") === "following"
              ? "Following"
              : view.params.get("studyMode") === "curve"
                ? markets[id][0] + " deliveries"
                : view.event?.title ||
                  (view.code && areas[view.code].name) ||
                  view.panelTitle ||
                  markets[id][1];
  const originKey = view.origin && underlying(view.origin.key);
  const region = originKey && geography(originKey, view.records);
  const mapped = useMemo(() => {
    if (!originKey) return view;
    const { records } = view;
    return {
      ...view,
      id: originKey,
      records: { ...records, minerals: { ...records.minerals, ...records.origins } },
    };
  }, [view, originKey]);
  const realView = failed ? { ...mapped, globe: false } : mapped;
  function selectOrigin(code) {
    setSideMode("details");
    setPanelOpen(!compact || !!code);
    change({ country: code, cam: null });
  }
  const panelAction = (
    <button
      type="button"
      key="panel"
      className={phone ? "panel-action fm-panel-toggle" : "panel-action"}
      ref={panelRef}
      title={panelLabel}
      aria-label={phone && !studio ? undefined : panelLabel}
      aria-expanded={panelOpen}
      aria-controls="workspace-panel"
      onClick={() => showPanel(!panelOpen, panelRef)}
    >
      {phone ? (
        <>
          <DestinationMark name="panel" />
          {studio ? "Details" : "Panel"}
        </>
      ) : panelOpen ? (
        <PanelLeftClose size={19} aria-hidden="true" />
      ) : (
        <PanelLeftOpen size={19} aria-hidden="true" />
      )}
    </button>
  );
  const timeline = !studio && !region && (
    <MarketTimeline
      key={id + (event?.id ?? "") + layer}
      mini={overview && !plotOpen && !view.params.has("date")}
      plotOpen={plotOpen}
      setPlotOpen={setPlotChoice}
      view={view}
      points={query.data?.points || []}
      showLatest={Boolean(view.lens || code || panel !== "overview" || (!compact && !panelOpen))}
      timing={quoteTiming(query)}
      showComparison={panelOpen || (compact && layer !== "radar")}
      onDate={onDate}
      onOpen={open}
      active={active && !(compact && panelOpen)}
      loading={query.isFetching}
      onRange={(range) => change({ range, date: null }, true)}
      onErrorRetry={() => query.refetch()}
    />
  );
  const stage = panelOpen ? (reading ? 2 : 1) : 0;
  function setStage(next) {
    if (!panelOpen && next) setSideMode("details");
    if (Boolean(next) !== panelOpen) showPanel(Boolean(next), summaryRef);
    setReading(next === 2 || (next === 1 && !panelOpen && plotOpen));
    if (!next) setPlotChoice(false);
  }
  const summary = compact && !studio && !view.origin && (
    <>
      <MarketSummary
        view={view}
        water={water}
        query={query}
        expanded={panelOpen}
        buttonRef={summaryRef}
        onToggle={() => {
          if (!panelOpen) setSideMode("details");
          showPanel(!panelOpen, summaryRef);
        }}
      />
      {phone && view.parent && !panelOpen && (
        <div className="fm-context">
          <button onClick={view.parent.go}>← Back to {view.parent.label}</button>
          {view.focus && (
            <button onClick={() => change({ space: "research" }, false, "map")}>Inspect history →</button>
          )}
        </div>
      )}
    </>
  );
  return (
    <div className="app-shell mk-shell" data-workspace="true">
      <div
        className="app-body"
        data-mode="markets"
        data-space={view.space}
        data-phone={phone || undefined}
        data-reading={(mapSheet && panelOpen && reading) || undefined}
        data-details-sheet={sheet || undefined}
        data-research-home={view.home || undefined}
        data-map-selection="true"
        data-sidebar-open={panelOpen}
      >
        <section className="map-header" aria-label="Markets controls" inert={sheet && panelOpen}>
          <div className="mr-product">
            {!phone && panelAction}
            <FisarMenu siteMenu={siteMenu} findingsCount={notebook.findings.length} onHome={resetHome}>
              {!view.home && (
                <SaveMarket {...{ notebook, view, title, query, water }} onFeedback={setFeedback} />
              )}
            </FisarMenu>
          </div>
          <h1 id="map-title" className="visually-hidden">
            {studio
              ? view.home
                ? "Research"
                : view.space === "briefing"
                  ? "Markets briefing"
                  : profile
                    ? profile.name
                    : derivative
                      ? perps[contract]?.[0] || "Perpetuals"
                      : view.params.get("studyMode") === "table"
                        ? "Market data"
                        : view.desk
                          ? view.panelTitle
                          : markets[id][1]
              : title}
          </h1>
          <MarketBar
            {...{ view, change, active, searching, compact, panelOpen, phone, watch }}
            panelAction={panelAction}
            onSearch={setSearching}
            togglePanel={() => showPanel(!panelOpen, panelRef)}
          >
            {contractPicker ? (
              <MarketSelect
                caption={
                  !choices.includes(contract)
                    ? "Choose market"
                    : perps[contract][0].length > 13
                      ? contract.split(":")[1]
                      : perps[contract][0]
                }
                title={perps[contract] ? perps[contract][0] + " · " + contract : pickerLabel}
                className="mk-market mr-contract-picker"
                aria-label={pickerLabel}
                value={choices.includes(contract) ? contract : ""}
                onChange={(e) =>
                  change({ contract: e.target.value, studyMode: weekend ? "weekend" : "perp" })
                }
              >
                {!choices.includes(contract) && (
                  <option disabled value="">
                    Choose market
                  </option>
                )}
                {choices.map((k) => (
                  <option key={k} value={k}>
                    {perps[k][0] + " · " + k}
                  </option>
                ))}
              </MarketSelect>
            ) : profile ? (
              <MarketSelect
                className="mk-market"
                aria-label="Research subject"
                caption={
                  profile.group === "companies" || profile.group === "funds" ? profile.key : profile.name
                }
                title={profile.name}
                value={profile.key}
                onChange={(e) => change(profilePatch(e.target.value))}
              >
                {Object.entries(groups).map(([group, label]) => (
                  <optgroup key={group} label={label}>
                    {universe
                      .filter((a) => a.group === group)
                      .map((a) => (
                        <option key={a.key} value={a.key}>
                          {group === "commodities" ? a.name : a.key + " · " + a.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </MarketSelect>
            ) : (
              <MarketSelect
                caption={
                  globalBrief
                    ? view.params.get("brief") === "saved"
                      ? "Following"
                      : "Global"
                    : view.origin?.name ||
                      (allMarkets ? "All markets" : instrument ? view.focus : markets[id][0])
                }
                title={
                  view.origin
                    ? view.origin.name
                    : instrument
                      ? view.focus +
                        " · " +
                        (catalog[view.focus]?.name ||
                          macro[view.focus]?.[0] ||
                          instruments[view.focus]?.[0] ||
                          view.focus)
                      : pickerLabel
                }
                className="mk-market"
                aria-label={pickerLabel}
                value={
                  globalBrief ? "" : view.origin?.key || (allMarkets ? "" : instrument ? view.focus : id)
                }
                onChange={(e) => {
                  const key = e.target.value;
                  if (isAdditional(key)) return change(studio ? profilePatch(key) : originPatch(key));
                  if (globalBrief && Object.hasOwn(markets, key))
                    return change({
                      ...lensPatch(null),
                      commodity: key,
                      brief: "market",
                      briefView: view.params.get("briefView"),
                    });
                  if (Object.hasOwn(markets, key)) return goWorld(key);
                  change({ ...route(key, view), sub: view.sub, studyMode: "price" });
                }}
              >
                {globalBrief && (
                  <option value="" disabled>
                    {view.params.get("brief") === "saved" ? "Following" : "Global"}
                  </option>
                )}
                {allMarkets && (
                  <option disabled value="">
                    All markets
                  </option>
                )}
                {instrument && (
                  <optgroup label={Object.hasOwn(macro, view.focus) ? "Macro" : "Companies & funds"}>
                    {Object.entries(Object.hasOwn(macro, view.focus) ? macro : instruments).map(
                      ([key, [name]]) => (
                        <option key={key} value={key}>
                          {key + " · " + name}
                        </option>
                      ),
                    )}
                  </optgroup>
                )}
                {instrument ? <optgroup label="Commodities">{commodityOptions}</optgroup> : commodityOptions}
                {view.space !== "briefing" && (
                  <optgroup label="More commodities">
                    {universe
                      .filter((a) => a.group === "commodities" && !a.core)
                      .map((a) => (
                        <option key={a.key} value={a.key}>
                          {a.name}
                        </option>
                      ))}
                  </optgroup>
                )}
              </MarketSelect>
            )}
          </MarketBar>
        </section>
        {!phone && summary}
        {(sheet || (phone && view.origin)) && panelOpen && (
          <button
            className="mr-scrim"
            tabIndex={-1}
            aria-label="Dismiss details"
            aria-hidden="true"
            onClick={() => showPanel(false)}
          />
        )}
        <aside className={mapSheet ? "sidebar fm-map-sheet" : "sidebar"} aria-label="Workspace sidebar">
          {mapSheet && (
            <SheetHeader stage={stage} onStage={setStage}>
              {summary}
            </SheetHeader>
          )}
          {mapSheet && timeline}
          {!sheet && !mapSheet && <SidebarResizer />}
          <div
            id="workspace-panel"
            className="sidebar-panel"
            role={sheet ? "dialog" : "region"}
            aria-modal={sheet || undefined}
            aria-label="Market details"
            hidden={!panelOpen}
          >
            <FeedContext.Provider value={view.records}>
              {sheet && panelOpen && (
                <SheetHeader onStage={() => showPanel(false)}>
                  <strong>{panelSubject}</strong>
                  <button
                    className="mr-sheet-close"
                    ref={sheetRef}
                    onClick={() => showPanel(false)}
                    aria-label="Close details"
                  >
                    Done
                  </button>
                </SheetHeader>
              )}
              <StudioSidebar
                {...{ view, change, watch, setHost, sideMode, setSideMode }}
                active={active && panelOpen}
              >
                {view.origin && <OriginPanel {...{ view, region, change, selectOrigin }} />}
                {!studio && !view.origin && (
                  <MarketPanel
                    watch={watch}
                    compact={compact}
                    view={view}
                    query={query}
                    water={water}
                    change={change}
                    open={open}
                    locate={locate}
                    explore={explore}
                    highlight={highlight}
                    onHighlight={setHighlight}
                    cluster={cluster?.scope === scope ? cluster.events : null}
                    clearCluster={() => setCluster(null)}
                  />
                )}
              </StudioSidebar>
            </FeedContext.Provider>
          </div>
        </aside>
        <main
          className="workspace"
          aria-labelledby={studio ? "mr-heading" : "map-title"}
          inert={(sheet || (compact && !phone) || (mapSheet && reading)) && panelOpen}
        >
          {studio ? (
            <ErrorBoundary
              compact
              label={view.space === "briefing" ? "Briefing" : "Research"}
              resetKey={view.params.toString()}
            >
              <Suspense fallback={<div role="status">Loading…</div>}>
                <FeedContext.Provider value={view.records}>
                  <PanelContext.Provider
                    value={{
                      host,
                      sheet,
                      panelOpen,
                      detailsOpen: panelOpen && linked,
                      active,
                      showPanel: (show, origin) => {
                        if (show) setSideMode("details");
                        showPanel(show, origin);
                      },
                      locate,
                      explore,
                      onHighlight: setHighlight,
                    }}
                  >
                    <Studio {...{ view, query, change, active, watch, open, compact, phone }} />
                  </PanelContext.Provider>
                </FeedContext.Provider>
              </Suspense>
            </ErrorBoundary>
          ) : (
            <section className="map-pane" aria-labelledby="map-title">
              <div className="map-stage">
                <div ref={frameRef} className="map-frame" aria-label="Commodity map">
                  {region && !region.values ? (
                    <div className="map-loading" role="status">
                      {view.coveragePending ? "Loading production…" : "Production unavailable"}
                    </div>
                  ) : (
                    <MarketMap
                      view={realView}
                      locate={view.origin ? selectOrigin : locate}
                      explore={explore}
                      camera={camera}
                      onCamera={onCamera}
                      open={open}
                      fit={fit}
                      status={status}
                      again={again}
                      cameraHost={cameraHost}
                      highlight={highlight}
                      onHighlight={setHighlight}
                      onDetails={() => {
                        setSideMode("details");
                        showPanel(true);
                      }}
                      onCluster={(group) => {
                        setSideMode("details");
                        setCluster({ scope, events: group });
                        showPanel(true);
                      }}
                      onUnavailable={unavailable}
                    >
                      {region ? (
                        <div className="mk-tools">
                          <div className="mk-navigation">
                            {code && (
                              <button className="mk-world" onClick={() => selectOrigin(null)}>
                                World
                              </button>
                            )}
                            <MapViewToggle
                              view={view.globe ? "3d" : "2d"}
                              globeUnavailable={failed}
                              onChange={(v) => change({ view: v }, true)}
                            />
                          </div>
                          <div className="mk-map-key">
                            <div className="mk-legend">
                              <small>
                                {code ? areas[code].name + " · " : ""}
                                {region.name} · {region.year}
                              </small>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <MapTools
                          phone={phone}
                          view={realView}
                          change={change}
                          explore={explore}
                          failed={failed}
                          goWorld={goWorld}
                          setStatus={setStatus}
                        />
                      )}
                    </MarketMap>
                  )}
                  <div className="mk-camera-slot" ref={setCameraHost} />
                  {!mapSheet && timeline}
                </div>
              </div>
            </section>
          )}
        </main>
      </div>
      <div className="save-toast mk-feedback" role="status">
        {feedback}
      </div>
    </div>
  );
}
