import { useEffect, useRef, useState } from "react";
import { Maximize, Minimize, Scan, Ruler, Layers, ChevronDown, X } from "lucide-react";
import { passPair } from "../../components/land/reviewPair.js";
import { createPortal } from "react-dom";
import { backgrounds } from "../mapTools.js";
import { pauseAllPlayback } from "../../services/usePlayback.js";
import MapLayerToggles from "./MapLayerToggles.jsx";
import MapViewToggle from "./MapViewToggle.jsx";

function Background({ ui }) {
  const [name, source] = backgrounds[ui.basemap];
  return <label className="background-choice" title={name + " · " + source + " · background only"}>
    <span>{name}</span>
    <ChevronDown size={12} aria-hidden="true"/>
    <span className="background-source">{source}</span>
    <select aria-label="Background map" value={ui.basemap} onChange={(e) => ui.setBasemap(e.target.value)}>
      {Object.entries(backgrounds).map(([id, [label, credit]]) =>
        <option key={id} value={id}>{label} · {credit}</option>)}
    </select>
  </label>;
}

function LayerMenu({ ws, layers }) {
  const { ui, refs, globeShown } = ws;
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const panel = useRef(null);
  const trigger = useRef(null);
  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector("button")?.focus({ preventScroll: true });
    const outside = (event) => {
      if (!root.current?.contains(event.target) && !panel.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.target instanceof HTMLOptionElement || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const toggle = () => {
    if (!open) {
      const picker = refs.mapFrameRef.current?.querySelector("details.scene-comparison[open]");
      if (picker) picker.open = false;
    }
    setOpen(!open);
  };
  const host = ui.panelOpen && !ui.focused && !ws.sel.inspection ? ui.sideHost : ui.mapToolsHost;
  const key = globeShown && !ws.map.catalogOnMap && ws.map.sceneOverlay &&
    (ws.v.landSite ? ws.land.layer : ws.v.site && ws.sel.siteLayer);
  return <div className="layers-menu" ref={root}>
    <button type="button" className="layers-trigger" aria-label="Layers" title="Layers" ref={trigger} aria-expanded={open} aria-controls="layers-options"
      onClick={toggle} disabled={Boolean(ui.drawing || ui.measuring)}>
      <Layers size={16} aria-hidden="true" /><span className="layers-label">Layers</span>
      {key === "water" && <span className="globe-key"><i className="ir-blue" /><span>Very dark returns</span></span>}
      {key === "change" && <span className="globe-key"><i className="key-darker" />Darker <i className="key-brighter" />Brighter</span>}
    </button>
    {host && createPortal(<section ref={panel} className="layers-options" id="layers-options" aria-label="Layer settings" hidden={!open}>
      <header><strong>Layers</strong><button type="button" aria-label="Close layers" onClick={close}><X size={16}/></button></header>
      <div className="map-layer-content" ref={ui.setLayersHost} />
      {globeShown ? <label className="background-row">
        Place names and borders
        <input type="checkbox" checked={ui.namesShown} onChange={(e) => ui.setNamesShown(e.target.checked)} />
      </label> : <div className="background-row">Background<Background ui={ui} /></div>}
      <MapLayerToggles coverage={layers.open.coverage} orbit={layers.open.orbit} onToggle={(key) => {
        layers.toggle(key);
        close();
      }} />
    </section>, host)}
  </div>;
}

function GlobeComparison({ ws }) {
  if (ws.ui.drawing || ws.map.catalogOnMap) return null;
  const pair = passPair(ws);
  if (!pair?.first || pair.a.date === pair.b.date || (!pair.gallery && !ws.draft?.view.from)) return null;
  const counted = pair.canInspect && ws.land.changing && ws.land.change.result?.land > 0;
  const open = () => {
    if (!pair.gallery && !ws.sel.siteBefore && !ws.images.comparison?.from) ws.sel.setSiteBefore(pair.a.date);
    ws.act.setMapView("2d");
    ws.sel.setInspection(counted ? { mode: "counted" } : { mode: "swipe", cut: 50 });
  };
  return <button className="globe-compare" type="button" onClick={open}
    aria-label={counted ? "Inspect counted pixels in 2D" : "Swipe in 2D"}>
    {counted ? "Counted pixels in 2D" : "Swipe in 2D"}
  </button>;
}

export default function MapStatus({ ws, layers }) {
  const { ui, refs, active, act, map, v, globeShown } = ws;
  const { focused, setFocused, measuring, setMeasuring } = ui;
  const focusButton = useRef(null);
  const { rulerRef, mapFrameRef } = refs;
  useEffect(() => {
    if (!focused && !measuring && !ui.drawing) return;
    const picker = mapFrameRef.current?.querySelector("details.scene-comparison[open]");
    if (picker) picker.open = false;
    if (measuring || ui.drawing) pauseAllPlayback();
  }, [focused, measuring, ui.drawing, mapFrameRef]);
  useEffect(() => {
    if (!active || (!focused && !measuring)) return;
    const key = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.target instanceof HTMLOptionElement || ui.drawing || document.querySelector("dialog[open]")) return;
      if (measuring) {
        setMeasuring(false);
        rulerRef.current?.focus({ preventScroll: true });
      } else {
        setFocused(false);
        focusButton.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active, focused, setFocused, measuring, setMeasuring, rulerRef, ui.drawing]);
  const toggle = () => {
    setFocused(!focused);
    if (act.narrow()) window.scrollTo({ top: 0, behavior: "instant" });
  };
  const focusLabel = focused ? "Exit focus" : "Focus map";
  const FocusIcon = focused ? Minimize : Maximize;
  return <div className="map-status" role="group" aria-label="Map tools">
    <LayerMenu ws={ws} layers={layers} />
    {!ui.drawing && !measuring && !ws.sel.inspection && <MapViewToggle view={globeShown ? "3d" : "2d"}
      globeUnavailable={ui.globeUnavailable} onChange={act.setMapView} />}
    {globeShown && (v.landSite || v.site) && <GlobeComparison ws={ws} />}
    <div className="map-geography" ref={ui.setStatusHost} />
    {!globeShown && map.focusBbox && <button type="button" onClick={act.fitSelection} title="Fit study area" aria-label="Fit study area"><Scan size={16}/><span>Recenter</span></button>}
    {!globeShown && <button type="button" ref={rulerRef} disabled={Boolean(ui.drawing)} aria-label="Measure" title="Measure distance or area" aria-pressed={measuring}
      onClick={() => { setMeasuring(!measuring); if (act.narrow()) refs.mapFrameRef.current?.scrollIntoView?.({ block: "end" }); }}>
      <Ruler size={16}/><span>Measure</span>
    </button>}
    <button type="button" ref={focusButton} className="focus-toggle" title={focusLabel} aria-label={focusLabel} aria-pressed={focused} onClick={toggle}>
      <FocusIcon size={15}/><span>{focusLabel}</span>
    </button>
  </div>;
}
