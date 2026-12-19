import { isAdditional, profilePatch, observations } from "./coverage.js";
import { useState } from "react";
import { ArrowUpRight, Check, ChevronDown, MapPin, Plus } from "lucide-react";
import DeskNav from "./DeskNav.jsx";
import { areas, eventCommodity, marketView, markets } from "./model.js";
import { deskView, instruments, macro, fmt } from "./deskModel.js";
import { contextView, lensPatch } from "./intelligence.js";
import { currentItem } from "./useFollowing.js";
import { useBenchmark } from "./useMarketFeeds.js";
import { applyMarketPatch } from "./marketNavigation.js";
import MarketPanel from "./MarketPanel.jsx";
import { Change, Day, Line, Row } from "./DeskWidgets.jsx";
import { savedMonitors, seriesFor } from "./research.js";

const ignore = () => {};

function WatchList({ watch, view, inspect, manage, browse }) {
  const monitors = savedMonitors();
  return (
    <div className="sidebar-scroll mk-content md-content mp-list">
      <Row
        title="Open Following"
        note="Alerts, comparisons & calendar"
        onClick={() => manage()}
        value={<ArrowUpRight size={16} />}
      />
      {watch.rows.length > 0 && <h3>Markets{watch.unread ? " · " + watch.unread + " updated" : ""}</h3>}
      {watch.rows.map(({ item, latest, move, unread }) => {
        const history =
          (isAdditional(item.focus)
            ? observations(item.focus, view.records)
            : seriesFor(item.focus, view.records)) || view.model.catalog[item.focus]?.series;
        return (
          <Row
            key={item.key}
            title={item.name}
            note={
              <>
                {unread && (latest.day ? "Updated · " : "Updated")}
                <Day day={latest.day} />
              </>
            }
            onClick={() => inspect(item)}
            value={
              latest.value != null ? (
                <>
                  {fmt(latest.value, 3)}
                  <small>
                    <Change value={move} />
                  </small>
                </>
              ) : undefined
            }
          >
            {history?.length > 1 && <Line mini series={history.slice(-21)} />}
          </Row>
        );
      })}
      {watch.rows.some((r) => r.move != null) && <small>Change since marked read</small>}
      {monitors.length > 0 && (
        <>
          <h3>Saved monitors</h3>
          {monitors.map((r) => (
            <Row key={r.search} title={r.name} onClick={() => manage(r)} />
          ))}
        </>
      )}
      {!watch.rows.length && !monitors.length && (
        <>
          <p>Follow a market to track it here.</p>
          {view.home || (!view.params.has("commodity") && !watch.current.focus) ? (
            <button className="mk-back" onClick={browse}>
              Browse markets
            </button>
          ) : (
            <button className="mk-back" onClick={() => watch.toggle()}>
              + Follow {watch.current.name}
            </button>
          )}
        </>
      )}
    </div>
  );
}

// Browse the existing compact market screens without editing the main URL or its back stack.
function BrowserPanel({ view: page, params, update, promote, active, watch }) {
  const { model, records, sources } = page;
  const local = deskView(contextView(marketView(params), params, { data: records, sources }), params, model);
  const view = {
    ...local,
    model,
    params,
    home: !params.has("commodity"),
    space: "map",
    pending: page.pending,
    deskPending: page.deskPending,
    deskError: page.deskError,
    feedError: page.feedError,
  };
  const { id, focus, desk, event, code } = view;
  const query = useBenchmark(
    id,
    active && (!desk || (!!focus && !instruments[focus] && !macro[focus] && focus !== "curves")),
  );
  const subject = currentItem(view);
  const followed = watch.rows.some((r) => r.item.key === subject.key);
  const isStudy =
    !!focus && !["companies", "etfs", "economy", "wire", "rules", "chain", "stake"].includes(focus);
  const name = desk ? view.panelTitle : code ? areas[code].name : event?.title || markets[id][0];
  const showMap = () => promote(params, { space: null });
  const openStudy = () =>
    promote(params, {
      space: "research",
      studyMode:
        focus === "curves" && records.strips?.[id]?.curve?.length
          ? "curve"
          : model.catalog[focus]
            ? "physical"
            : "price",
    });
  function change(patch) {
    if ("space" in patch && !("vs" in patch)) return promote(params, patch);
    if ("browse" in patch && view.lens && !("lens" in patch)) patch = { ...lensPatch(null), ...patch };
    update(applyMarketPatch(new URLSearchParams(params), patch));
  }
  const actions = (
    <div className="mp-tools">
      {!desk ? (
        <label className="md-switch">
          <span>{markets[id][0]}</span>
          <ChevronDown size={14} />
          <select
            aria-label="Sidebar commodity"
            value={id}
            onChange={(e) => change({ ...lensPatch(null), commodity: e.target.value })}
          >
            {Object.entries(markets).map(([k, [label]]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div>
        {(!desk || subject.focus) && (
          <button
            aria-pressed={followed}
            title={(followed ? "Unfollow " : "Follow ") + subject.name}
            aria-label={(followed ? "Unfollow " : "Follow ") + subject.name + " in sidebar"}
            onClick={() => watch.toggle(subject)}
          >
            {followed ? <Check size={16} /> : <Plus size={16} />}
          </button>
        )}
        {(!desk || view.nodes?.length > 0) && (
          <button title="Show on map" aria-label={"Show " + name + " on map"} onClick={showMap}>
            <MapPin size={15} />
          </button>
        )}
        {(isStudy || (!desk && !view.lens)) && (
          <button title="Open in Research" aria-label={"Open " + name + " in Research"} onClick={openStudy}>
            <ArrowUpRight size={16} />
          </button>
        )}
      </div>
    </div>
  );
  return (
    <>
      {!desk && actions}
      <MarketPanel
        actions={actions}
        compact={false}
        {...{ view, query, change, watch }}
        locate={(country, commodity = id) => change({ ...lensPatch(null, country), commodity })}
        open={(item, date) =>
          change({
            ...lensPatch(null),
            event: item.id,
            commodity: eventCommodity(item, id),
            scope: view.allEvents ? "all" : null,
            date,
          })
        }
        explore={(patch) => (Object.keys(patch).length ? change(patch) : showMap())}
        onHighlight={ignore}
        clearCluster={ignore}
      />
    </>
  );
}

export default function StudioSidebar({
  view,
  change,
  watch,
  setHost,
  sideMode,
  setSideMode,
  active,
  children,
}) {
  const [screens, save] = useState({});
  const selected = sideMode;
  const linked = selected === "details";
  function choose(mode, params) {
    if (!["details", "following"].includes(mode) && (params || !screens[mode])) {
      const initial =
        params ||
        new URLSearchParams({
          ...(mode !== "markets" || (!view.home && view.params.has("commodity"))
            ? { commodity: view.id }
            : {}),
          ...(mode === "world" ? {} : { desk: mode }),
        });
      save((prev) => ({ ...prev, [mode]: initial }));
    }
    setSideMode(mode);
  }
  function promote(params, patch) {
    const target = applyMarketPatch(new URLSearchParams(params), patch);
    const parent =
      view.space === "briefing"
        ? view.params.get("briefView") === "reports"
          ? "reporting"
          : "briefing"
        : view.space === "map"
          ? target.get("space") === "research"
            ? "map"
            : null
          : view.home
            ? null
            : "study";
    setSideMode("details");
    change(
      {
        ...lensPatch(null),
        space: null,
        commodity: null,
        range: null,
        desk: null,
        studyMode: null,
        ...Object.fromEntries(target),
      },
      false,
      parent,
    );
  }
  function inspect({ focus, code, id, desk }) {
    if (isAdditional(focus)) {
      setSideMode("details");
      return change(profilePatch(focus));
    }
    const mode = !focus ? "world" : ["explore", "briefing"].includes(desk) ? desk : "markets";
    choose(
      mode,
      new URLSearchParams({
        commodity: id,
        ...(focus ? { desk: mode, focus } : code ? { country: code } : {}),
      }),
    );
  }
  return (
    <>
      <DeskNav {...{ view, watch, selected, choose }} />
      <div ref={setHost} hidden={!linked} className="fs-host">
        {children}
      </div>
      {selected === "following" ? (
        <WatchList
          {...{ view, watch, inspect }}
          browse={() => choose("markets")}
          manage={(item) =>
            promote(
              new URLSearchParams(item?.search),
              item ? { space: "research" } : { space: "research", desk: "following", studyMode: "following" },
            )
          }
        />
      ) : (
        !linked && (
          <BrowserPanel
            key={selected}
            {...{ view, active, watch, promote }}
            params={screens[selected] || new URLSearchParams({ commodity: view.id, desk: selected })}
            update={(params) => choose(params.get("desk") || "world", params)}
          />
        )
      )}
    </>
  );
}
