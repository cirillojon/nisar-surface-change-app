import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CircleMarker, Polyline, Rectangle, useMap, useMapEvents } from "react-leaflet";
import { RotateCcw, Undo2, X } from "lucide-react";
import { coordinateLabel, scaleBar, measurement } from "../mapTools.js";
import { addPoint } from "../../services/drawing.js";

function mapReadout(map) {
  const point = map.getCenter().wrap();
  const y = map.getSize().y / 2;
  const width = 76;
  const km = map.distance(map.containerPointToLatLng([0, y]), map.containerPointToLatLng([width, y])) / 1000;
  return { coords: coordinateLabel(point.lat, point.lng), ...scaleBar(km, width) };
}

const stroke = { color: "#f9d761", weight: 3, fillOpacity: 0.14 };
const vertex = { color: "#222328", fillColor: stroke.color, weight: 2, fillOpacity: 1 };

function Ruler({ ws }) {
  const [points, setPoints] = useState([]);
  const [area, setArea] = useState(false);
  const done = area && points.length === 2;
  const { summary, bbox, reason, canUse, across } = measurement(points, area);
  function add(ll) {
    if (done) return;
    const point = ll.wrap();
    setPoints((old) => {
      if (area && old.length >= 2) return old;
      const gap = old.length ? map.latLngToContainerPoint(old.at(-1)).distanceTo(map.latLngToContainerPoint(ll)) : Infinity;
      return addPoint(old, [point.lat, point.lng], gap);
    });
  }
  const map = useMapEvents({ click: (e) => add(e.latlng) });
  const close = () => {
    ws.ui.setMeasuring(false);
    ws.refs.rulerRef.current?.focus({ preventScroll: true });
  };
  const open = () => {
    if (!canUse) return;
    if (area) ws.act.selectArea(bbox);
    else ws.act.selectLine(points.map(([lat, lng]) => [lng, lat]));
    ws.ui.setFocused(false);
  };
  return <>
    {points.length >= 2 && !across && (area
      ? <Rectangle bounds={points} pathOptions={stroke} interactive={false} />
      : <Polyline positions={points} pathOptions={stroke} interactive={false} />)}
    {points.map((p,i) => <CircleMarker key={i} center={p} radius={5} interactive={false} pathOptions={vertex} />)}
    {ws.ui.drawHost && createPortal(<section className="ruler-sheet" aria-label="Temporary measurement">
      <div className="ruler-actions">
        <div className="segmented" role="group" aria-label="Measurement type">
          {[false, true].map((box) => <button key={String(box)} type="button" aria-pressed={box === area}
            onClick={() => { if (box !== area) { setArea(box); setPoints([]); } }}>{box ? "Area" : "Distance"}</button>)}
        </div>
        <button aria-label="Undo measurement point" title="Undo point" disabled={!points.length} onClick={() => setPoints(points.slice(0,-1))}><Undo2 size={15} /></button>
        <button aria-label="Clear measurement" title="Start again" disabled={!points.length} onClick={() => setPoints([])}><RotateCcw size={15}/></button>
        <button aria-label="Close measurement" title="Close (Esc)" onClick={close}><X size={17}/></button>
      </div>
      <div className="ruler-value" role="status">{summary}{reason && <small>{reason}</small>}</div>
      <small>{area ? "Approximate rectangle area" : "Approximate surface distance"} · {points.length} points</small>
      <div className="ruler-actions">
        {!done && <button type="button" onClick={() => add(map.getCenter())}>Add center</button>}
        {canUse && <button className="ruler-use" type="button" onClick={open}>{area ? "Investigate area" : "Run profile"}</button>}
      </div>
      {canUse && !area && <small>Running a new profile can take 1–4 minutes.</small>}
    </section>, ws.ui.drawHost)}
  </>;
}

export default function MapUtilities({ ws }) {
  const map = useMap();
  const [info, setInfo] = useState(() => mapReadout(map));
  // Camera restoration and pixel framing move the map from a sibling's
  // effect. Keep the listener attached across renders so those moves
  // refresh the scale and coordinates as well as pointer gestures do.
  useLayoutEffect(() => {
    const refresh = () => setInfo(mapReadout(map));
    map.on("moveend resize", refresh);
    return () => { map.off("moveend resize", refresh); };
  }, [map]);
  return <>
    {ws.ui.measuring && <Ruler ws={ws}/>}
    {ws.ui.statusHost && createPortal(<>
      <span className="map-scale" style={{ width: info.size }} title="Distance at map center">{info.distance}</span>
      <input className="map-center" title="Map center · latitude, longitude" aria-label="Map center coordinates"
        readOnly value={info.coords} onFocus={(e) => e.currentTarget.select()} />
    </>, ws.ui.statusHost)}
  </>;
}
