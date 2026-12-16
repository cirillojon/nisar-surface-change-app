import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, ExternalLink, Globe2, Info, Link2 } from "lucide-react";
import SidebarResizer from "../../components/SidebarResizer.jsx";
import { api } from "../../services/api.js";
import { sitesQuery, siteQuery } from "../../services/queries.js";
import { useNotebook } from "../../services/notebook.js";
import ModeTabs from "../components/ModeTabs.jsx";
import MapHeader from "../components/MapHeader.jsx";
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
  sourceFor,
  quoteTiming,
} from "./model.js";
import MarketPanel from "./MarketPanel.jsx";
import MarketTimeline from "./MarketTimeline.jsx";
import MarketMap from "./MarketMap.jsx";
import { MarketSummary, MapKey, CommodityMark } from "./MarketSummary.jsx";
import "./markets.css";

function useMarketNavigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const view = marketView(params);
  const change = useCallback(
    (patch, replace = false) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      navigate("?" + next, { replace, state: location.state, preventScrollReset: true });
    },
    [params, location.state, navigate],
  );
  return { view, change };
}

function usePassWater({ layer, frame, day }) {
  const slug = layer === "radar" ? frame.items[day].split("/")[0] : null;
  const sites = useQuery({ ...sitesQuery(), enabled: !!slug });
  const siteId = slug ? sites.data?.find((s) => s.slug === slug)?.id : null;
  const site = useQuery(siteQuery(siteId ?? null));
  return site.data?.observations?.find((o) => o.metric === "water_pct" && o.observed_on === day)?.value;
}

function RegionKey({ id }) {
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

function MapTools({ view, change, failed, goWorld, setStatus }) {
  const { id, event, code, layer, day, views, panel, allEvents } = view;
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
        {(event || code) && (
          <button
            className="mk-world"
            title="Back to world production"
            aria-label="World production"
            onClick={() => goWorld(id)}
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
          {code ? (
            <RegionKey id={id} key={id} />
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

const mobile = "(max-width: 760px)";
export default function Markets({ siteMenu, active }) {
  const { view, change: navigate } = useMarketNavigation();
  const { id, code, event, layer, panel } = view;
  const [compact, setCompact] = useState(() => window.matchMedia(mobile).matches);
  const [panelOpen, setPanelOpen] = useState(() => !compact && window.innerHeight > 510);
  const [plotOpen, setPlotOpen] = useState(() => window.innerHeight > 510);
  const [cluster, setCluster] = useState(null);
  const scope = id + "/" + view.allEvents;
  const [highlight, setHighlight] = useState(null);
  const [cameraHost, setCameraHost] = useState(null);
  const water = usePassWater(view);
  const titleRef = useRef(null);
  const panelRef = useRef(null);
  const summaryRef = useRef(null);
  const desktopPanel = useRef(true);
  useEffect(() => {
    const media = window.matchMedia(mobile);
    const resize = () => {
      setCompact(media.matches);
      setPanelOpen(!media.matches && desktopPanel.current && window.innerHeight > 510);
    };
    const short = window.matchMedia("(max-height: 510px)");
    const rotate = () => {
      setPlotOpen(!short.matches);
      resize();
    };
    resize();
    media.addEventListener("change", resize);
    short.addEventListener("change", rotate);
    return () => {
      media.removeEventListener("change", resize);
      short.removeEventListener("change", rotate);
    };
  }, []);
  const showPanel = (show) => {
    setPanelOpen(show);
    if (!compact) desktopPanel.current = show;
    if (!show) {
      setHighlight(null);
      setCluster(null);
    }
    requestAnimationFrame(() => {
      const trigger = compact ? summaryRef.current : panelRef.current;
      trigger?.focus({ preventScroll: true });
    });
  };
  useEffect(() => {
    if (!panelOpen || !compact) return;
    const escape = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      setPanelOpen(false);
      setCluster(null);
      requestAnimationFrame(() => summaryRef.current?.focus({ preventScroll: true }));
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [panelOpen, compact]);
  const change = (patch, replace = false) => {
    setCluster(null);
    setHighlight(null);
    navigate(patch, replace);
  };
  const [failed, setFailed] = useState(false);
  const [fit, setFit] = useState(0);
  const [copy, setCopy] = useState("");
  const [status, setStatus] = useState(null);
  const notebook = useNotebook();
  const query = useQuery({
    queryKey: ["market", id],
    queryFn: async ({ signal }) => (await api.get("/api/markets/" + id, { signal })).data,
    enabled: active,
    staleTime: 90000,
    refetchInterval: 120000,
    retry: 1,
  });
  const title = event
    ? event.title + (panelOpen ? "" : " · " + event.place)
    : code
      ? areas[code].name
      : panel === "events"
        ? view.allEvents
          ? "World events"
          : markets[id][0] + " events"
        : "World production";
  const again = useCallback(() => setFit((n) => n + 1), []);
  const goWorld = (key) => {
    again();
    if (compact) setPanelOpen(false);
    change({ commodity: key, event: null, date: null, country: null, layer: null, browse: null, scope: null });
  };
  const open = (e, date) => {
    setPanelOpen(!compact && window.innerHeight > 510);
    change({
      commodity: eventCommodity(e, id),
      event: e.id,
      date,
      browse: null,
      country: null,
      layer: e === event ? layer : null,
    });
  };
  const locate = (country) => {
    setPanelOpen(!compact && window.innerHeight > 510);
    change({ country, event: null, date: null, layer: null, browse: null, scope: null });
  };
  const unavailable = useCallback(() => setFailed(true), []);
  const onDate = useCallback((d) => navigate({ date: d }, true), [navigate]);
  const shareView = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopy("Copied");
    } catch {
      setCopy("Copy the address bar");
    }
  };
  useEffect(() => {
    if (!copy) return;
    const timer = setTimeout(() => setCopy(""), 2400);
    return () => clearTimeout(timer);
  }, [copy]);
  const realView = failed ? { ...view, globe: false } : view;
  return (
    <div className="app-shell mk-shell" data-workspace="true">
      <div className="app-body" data-mode="markets" data-map-selection="true" data-sidebar-open={panelOpen}>
        <MapHeader
          siteMenu={siteMenu}
          title={title}
          titleRef={titleRef}
          panelOpen={panelOpen}
          panelButtonRef={panelRef}
          showPanelLabel="Show markets"
          onTogglePanel={() => showPanel(!panelOpen)}
          modes={
            <ModeTabs
              mode="markets"
              findingsCount={notebook.findings.length}
              onReselect={() => showPanel(!panelOpen)}
            />
          }
          search={
            <div className="mk-selector">
              {compact && <CommodityMark id={id} />}
              <select
                className="mk-market"
                aria-label="Commodity"
                value={id}
                onChange={(e) => goWorld(e.target.value)}
              >
                {Object.entries(markets).map(([key, [label]]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          }
          investigationTools={
            <button
              className="btn map-action"
              title="Copy market view"
              aria-label="Copy market view"
              onClick={shareView}
            >
              {copy === "Copied" ? <Check size={16} /> : <Link2 size={16} />}
              <span>Share</span>
              <span role="status" className="mk-copy-result">
                {copy}
              </span>
            </button>
          }
        />
        {compact && (
          <MarketSummary
            view={view}
            water={water}
            query={query}
            expanded={panelOpen}
            buttonRef={summaryRef}
            onToggle={() => showPanel(!panelOpen)}
          />
        )}
        <aside className="sidebar" aria-label="Workspace sidebar">
          <SidebarResizer />
          <div
            id="workspace-panel"
            className="sidebar-panel"
            role="tabpanel"
            aria-labelledby="mode-markets"
            hidden={!panelOpen}
          >
            <MarketPanel
              compact={compact}
              view={view}
              query={query}
              water={water}
              change={change}
              open={open}
              locate={locate}
              highlight={highlight}
              onHighlight={setHighlight}
              cluster={cluster?.scope === scope ? cluster.events : null}
              clearCluster={() => setCluster(null)}
            />
          </div>
        </aside>
        <main className="workspace" aria-labelledby="map-title" inert={compact && panelOpen}>
          <section className="map-pane" aria-labelledby="map-title">
            <div className="map-stage">
              <div className="map-frame" aria-label="Commodity map">
                <MarketMap
                  view={realView}
                  locate={locate}
                  open={open}
                  fit={fit}
                  status={status}
                  again={again}
                  cameraHost={cameraHost}
                  highlight={highlight}
                  onHighlight={setHighlight}
                  onCluster={(group) => {
                    setCluster({ scope, events: group });
                    showPanel(true);
                  }}
                  onUnavailable={unavailable}
                >
                  <MapTools
                    view={realView}
                    change={change}
                    failed={failed}
                    goWorld={goWorld}
                    setStatus={setStatus}
                  />
                </MarketMap>
                <div className="mk-camera-slot" ref={setCameraHost} />
                <MarketTimeline
                  key={id + (event?.id ?? "") + layer}
                  plotOpen={plotOpen}
                  setPlotOpen={setPlotOpen}
                  view={view}
                  points={query.data?.points || []}
                  showLatest={Boolean(code || panel !== "overview" || (!compact && !panelOpen))}
                  timing={quoteTiming(query)}
                  showComparison={panelOpen || (compact && layer !== "radar")}
                  onDate={onDate}
                  onOpen={open}
                  active={active && !(compact && panelOpen)}
                  loading={query.isFetching}
                  onRange={(range) => change({ range, date: null }, true)}
                  onErrorRetry={() => query.refetch()}
                />
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
