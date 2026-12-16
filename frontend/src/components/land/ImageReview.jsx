import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { latLngBounds } from "leaflet";
import { CircleMarker, ImageOverlay, Pane, Rectangle, useMap } from "react-leaflet";
import { Columns2, Crosshair, X } from "lucide-react";
import { passPair } from "./reviewPair.js";
import { pauseAllPlayback } from "../../services/usePlayback.js";
import { LAYERS, layerLegend } from "../../services/layers.js";
import { BLUR_RADIUS, CHANGED_DB, WATER_DB } from "../../services/landchange.js";
import ChangeKey from "./ChangeKey.jsx";
import { cellCenter, countedExtent, displayCell, splitClip } from "./reviewGrid.js";
import "./ImageReview.css";

const statusText = {
  missing: "No coverage on one or both dates",
  excluded: "Excluded · likely water on both dates",
  below: "Eligible · within threshold",
  brighter: "Counted · brighter",
  darker: "Counted · darker",
};
const db = (x) => Number.isFinite(x) ? x.toFixed(2) + " dB" : "no data";
const signedDb = (x) => (x > 0 ? "+" : "") + db(x);
const kernelWidth = BLUR_RADIUS * 2 + 1;
const count = (x) => x.toLocaleString();
const pairBounds = ([w, s, e, n]) => [[s, w], [n, e]];

/** Both sides are clipped, so translucent imagery and gaps reveal the same basemap. */
function ReviewImage({ url, bounds, cut, first, opacity, onError, mask = false }) {
  const map = useMap();
  const image = useRef(null);
  // React Leaflet creates the image element in a passive mount effect.
  useEffect(() => {
    const element = image.current?.getElement();
    if (!element) return;
    function clip() {
      const left = map.latLngToContainerPoint(bounds[0]).x;
      const right = map.latLngToContainerPoint(bounds[1]).x;
      element.style.clipPath = cut == null ? "" : splitClip(left, right, cut * map.getSize().x / 100, first);
    }
    clip();
    map.on("move zoom zoomend resize", clip);
    return () => { map.off("move zoom zoomend resize", clip); };
  }, [map, bounds, cut, first]);
  return <ImageOverlay ref={image} className={mask ? "ir-mask" : ""} url={url} bounds={bounds}
    opacity={opacity} eventHandlers={{ error: onError }} />;
}

function useGrid(ws, pair, enabled) {
  const [detail, update] = useState(null);
  const { maps, removeShift } = ws?.land ?? {};
  const { a, b } = pair ?? {};
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    maps.inspect(a, b, removeShift).then((grid) => {
      if (current) update({ grid, a, b, maps, removeShift });
    });
    return () => { current = false; };
  }, [maps, a, b, enabled, removeShift]);
  return detail?.a === a && detail?.b === b && detail?.maps === maps && detail?.removeShift === removeShift
    ? detail?.grid : null;
}

function Readout({ grid, point, selected, choose, mask, setMask, shift, onFrame }) {
  const map = useMap();
  const reading = useRef(null);
  useEffect(() => {
    if (point) reading.current?.scrollIntoView?.({ block: "nearest", container: "nearest" });
  }, [grid, point]);
  if (!grid) return <span role="status">Reading both HH grids…</span>;
  if (grid.error) return <span role="alert">{grid.error}</span>;
  const center = () => {
    const { lat, lng } = map.getCenter();
    choose({ latitude: lat, longitude: lng });
  };
  const sample = selected == null ? null : grid.sample(selected);
  return <>
    <div className="ir-actions">
      <button type="button" onClick={setMask}>{mask ? "Show full layer" : "Show counted pixels"}</button>
      <button type="button" onClick={center}>Inspect center</button>
      {grid.strongest != null && <button type="button" onClick={() => choose(grid.strongest)}>Locate strongest</button>}
      {grid.countedBounds && <button type="button" onClick={onFrame} title="Frame all counted pixels without changing the measurement area">Frame cluster</button>}
    </div>
    <div className="ir-reading" ref={reading} role="status">
      <b>{count(grid.brighter + grid.darker)} counted · {count(grid.land)} eligible</b> · beyond ±{CHANGED_DB} dB
      {sample ? <>
        <div><b>{statusText[sample.status]}</b> · {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}</div>
        <div>Smoothed change <b>{signedDb(sample.difference)}</b>{shift && " · " + signedDb(grid.shift) + " shift removed"}</div>
        <div>HH grid at point {db(sample.before)} → {db(sample.after)}</div>
      </> : <div>{point ? "Outside the image. " : ""}Select a point to inspect its brightness.</div>}
    </div>
    <details onToggle={({ currentTarget }) => {
      if (currentTarget.open) currentTarget.scrollIntoView?.({ block: "start", container: "nearest" });
    }}>
      <summary>Coverage &amp; key</summary>
      <div>Red · {count(grid.brighter)} brighter. Blue · {count(grid.darker)} darker. Gray · {count(grid.land - grid.brighter - grid.darker)} eligible within threshold.</div>
      <div>Dotted · {count(grid.commonPixels - grid.land)} excluded as likely water (below {WATER_DB} dB twice). Striped · {count(grid.totalPixels - grid.commonPixels)} missing on one or both dates.</div>
      <div>Patterns appear in the counted view. Coordinates are approximate. HH readings describe one cell of the exported 8-bit grid.</div>
      <div>The threshold uses the change in brightness smoothed over a {kernelWidth} × {kernelWidth} neighborhood{shift && ", after removing the area-wide median shift of " + signedDb(grid.shift)}. Brightness alone cannot establish a cause.</div>
    </details>
  </>;
}

function Key({ pair, ws }) {
  const legend = pair.gallery ? layerLegend(pair.layer, ws.data.backscatterLegend) : ws.map.siteLegend;
  if (pair.layer === "water") return <>
    <span><i className="ir-blue" />HH below −18 dB</span>
    <span><i className="ir-gray" />HH ≥ −18 dB</span>
    {ws.map.footprintOverlay && <span><i className="ir-hatch" />Outside shared footprint</span>}
    <div>Calm water and smooth bare ground can both look dark.</div>
  </>;
  if (pair.layer === "change") return <ChangeKey />;
  return <span>{legend?.text || LAYERS[pair.layer]?.label || "Line-of-sight displacement"}</span>;
}

function Split({ cut, setCut, pair, divider }) {
  return <div className="ir-split" style={{ "--cut": cut + "%" }}>
    <input ref={divider} type="range" aria-label="Swipe divider" min="0" max="100" value={cut}
      aria-valuetext={`${cut}% ${pair.a.date}, ${100 - cut}% ${pair.b.date}`}
      onChange={(e) => setCut(Number(e.target.value))} />
  </div>;
}

export default function ImageReview({ ws, children }) {
  const map = useMap();
  const pair = passPair(ws);
  const { inspection, setInspection } = ws?.sel ?? {};
  const { mode: view, cut = 50, point, framed } = inspection ?? {};
  const [failed, setFailed] = useState(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const trigger = useRef(null);
  const divider = useRef(null);
  const shortcut = useRef(null);
  const returning = useRef(false);
  const canCompare = Boolean(pair?.first && pair.a.date !== pair.b.date);
  const inspecting = Boolean(canCompare && pair.canInspect && ws.land.changing && (view === "change" || view === "counted"));
  const active = canCompare && (inspecting || view === "swipe" || view === "before" || view === "after");
  const grid = useGrid(ws, pair, inspecting);
  const close = useCallback(() => {
    returning.current = true;
    setInspection(null);
    setKeyOpen(false);
  }, [setInspection]);
  useLayoutEffect(() => {
    if (!returning.current) return;
    returning.current = false;
    const previous = shortcut.current?.isConnected ? shortcut.current : trigger.current;
    previous?.focus({ preventScroll: true });
    shortcut.current = null;
  }, [active, keyOpen]);
  useEffect(() => {
    if (!active && !keyOpen) return;
    const frame = map.getContainer().closest(".map-frame");
    if (active) {
      pauseAllPlayback();
      // Keep the dates but put away the picker for both entry points.
      const picker = frame?.querySelector(".scene-comparison[open]");
      if (picker) picker.open = false;
      shortcut.current = frame?.querySelector(".show-counted:focus");
      if (shortcut.current) trigger.current?.focus({ preventScroll: true });
    }
    function returnToTimeline(event) {
      const summary = event.target.closest(".scene-comparison > summary");
      if (!summary) return;
      if (active && summary.parentElement.open) event.preventDefault();
      shortcut.current = null;
      setInspection(null);
      setKeyOpen(false);
    }
    function onEscape(event) {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]") ||
        event.target.closest?.(".layers-menu:has([aria-expanded=true]), .place-search, .workspace-brand")) return;
      event.stopPropagation();
      close();
    }
    document.addEventListener("keydown", onEscape, true);
    frame?.addEventListener("click", returnToTimeline, true);
    return () => {
      document.removeEventListener("keydown", onEscape, true);
      frame?.removeEventListener("click", returnToTimeline, true);
    };
  }, [active, keyOpen, close, map, setInspection]);
  if (!pair) return children(null);
  const { a, b, layer, gallery, bbox } = pair;
  const mask = view === "counted";
  const bounds = pairBounds(bbox);
  const opacity = ws.ui.overlayOpacity;
  const selected = inspecting && point && grid?.sample ? displayCell(bbox, grid, point) : null;
  const extent = inspecting && countedExtent(bbox, grid);
  const frameCounted = () => {
    if (!extent) return;
    const size = map.getSize();
    const zoom = map.getBoundsZoom(extent, false, [size.x * 0.42, size.y * 0.58]);
    const center = map.unproject(map.project(extent[0]).add(map.project(extent[1])).divideBy(2));
    ws.sel.setCamera([center.lng, center.lat, zoom]);
    setInspection({ mode: "counted", framed: true });
  };
  const choose = (location) => {
    if (!inspecting) return;
    if (typeof location !== "number") return setInspection({ mode: view, point: location });
    const target = cellCenter(bbox, grid, location);
    setInspection({ mode: view, point: target });
    ws.sel.setCamera([target.longitude, target.latitude, Math.min(map.getMaxZoom(), Math.max(map.getZoom(), 14))]);
  };
  const open = (mode) => {
    if (mode === "change") ws.sel.setLandLayer("change");
    if (!gallery && !ws.sel.siteBefore && !ws.images.comparison?.from) ws.sel.setSiteBefore(a.date);
    setFailed(null);
    setInspection(mode === "swipe" ? { mode, cut } : { mode });
    setKeyOpen(false);
  };
  const details = ws.land.change;
  const changeUrl = mask ? grid?.url : !details.pending && details.result?.url;
  const urls = !active ? [] : inspecting ? [changeUrl] : [view !== "after" && pair.first, view !== "before" && pair.second];
  const changeKey = !active && layer === "change";
  return <>
    {children(active ? choose : null)}
    {active && (
      <Pane name="image-review" style={{ zIndex: 410, pointerEvents: "none" }}>
        {urls.map((url, index) => url && <ReviewImage key={view + index} url={url} bounds={bounds}
          first={index === 0} cut={view === "swipe" ? cut : null} mask={inspecting && mask}
          opacity={opacity} onError={() => setFailed(url)} />)}
        {mask && extent && framed && <Rectangle bounds={latLngBounds(extent).pad(0.08)}
          className="ir-extent" interactive={false}
          pathOptions={{ dashArray: "5 5", fill: false, color: "#fff", weight: 2 }} />}
        {selected != null && <CircleMarker center={[point.latitude, point.longitude]} radius={7} className="ir-point"
          pathOptions={{ color: "#fff", weight: 2, fillOpacity: 0 }} interactive={false} />}
      </Pane>
    )}
    {active && view === "swipe" && createPortal(<Split divider={divider} cut={cut}
      setCut={(cut) => setInspection({ mode: "swipe", cut })} pair={pair} />, map.getContainer().parentNode)}
    {createPortal(
      <section className="ir-tools" data-inspecting={inspecting || undefined} aria-label="Image comparison tools" data-active={active ? "true" : undefined}>
        {active && <h2>{inspecting ? "Inspect change" : "Compare images"}</h2>}
        <div className="ir-actions">
          <div className={active ? "segmented" : "ir-modes"} role="group" aria-label="Image comparison mode">
            {active && <button type="button" aria-pressed={view === "before"} onClick={() => open("before")}>Before</button>}
            {canCompare && <button type="button" ref={trigger} aria-pressed={view === "swipe"}
              onClick={(event) => {
                open("swipe");
                if (!event.detail) requestAnimationFrame(() => divider.current?.focus({ preventScroll: true }));
              }}><Columns2 size={14} />Swipe</button>}
            {active && <button type="button" aria-pressed={view === "after"} onClick={() => open("after")}>After</button>}
            {canCompare && pair.canInspect && <button type="button" aria-pressed={inspecting}
              onClick={() => { if (!inspecting) open("change"); }}><Crosshair size={14} />{active ? "Change" : "Inspect"}</button>}
          </div>
          {!active && <button type="button" aria-expanded={keyOpen} aria-label="Map layer key"
            onClick={() => setKeyOpen(!keyOpen)}>
            {layer === "water" && <><i className="ir-blue" /><span className="ir-key-preview">&lt; −18 dB · </span></>}
            {changeKey && <><i className="ir-dual" /></>}Key
          </button>}
          {active && <button type="button" aria-label="Close map comparison" onClick={close}><X size={16} /></button>}
        </div>
        {keyOpen && !active && <div className="ir-key"><Key pair={pair} ws={ws} /></div>}
        {active && <>
          <div className="ir-caption">
            <span>{a.date}{a.quality && " · " + a.quality}</span>
            <span aria-hidden="true">→</span>
            <span>{b.date}{b.quality && " · " + b.quality}</span>
          </div>
          {!inspecting && pair.fallback && <div className="ir-warning">Showing source colors on both dates.</div>}
          {pair.reason && <div className="ir-warning">Visual only · {pair.reason}</div>}
          {failed && urls.includes(failed) && <span role="alert">Image unavailable</span>}
          {inspecting && !mask && details.result?.error && <span role="alert">{details.result.error}</span>}
          {inspecting && <Readout grid={grid} selected={selected} point={point} choose={choose} onFrame={frameCounted}
            mask={mask} setMask={() => setInspection({ mode: mask ? "change" : "counted", point })} shift={ws.land.removeShift} />}
        </>}
      </section>
    , active && ws.ui.drawHost ? ws.ui.drawHost : map.getContainer().parentNode)}
  </>;
}
