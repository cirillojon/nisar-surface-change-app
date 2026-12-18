import { useEffect, useRef, useState } from "react";
import { Cartesian3, Math as CesiumMath, Rectangle, ScreenSpaceEventHandler, ScreenSpaceEventType } from "cesium";

import { GLOBE_HOME, wholeEarthHeight, cameraBox, focusLines, markersOf, overlayShapes, spanAtZoom } from "../services/globe.js";
import { useStableCallback } from "../services/useStableCallback.js";
import { validCamera } from "../workspace/investigation.js";
import GlobeControls from "./globe/GlobeControls.jsx";
import { lonLatAt } from "./globe/geo.js";
import { GlobeAreaDrawer, GlobeLineDrawer } from "./globe/GlobeDrawing.jsx";
import { GlobeImage, GlobeRegionTile } from "./globe/GlobeImage.jsx";
import GlobeOrbit from "./globe/GlobeOrbit.jsx";
import { useCesiumGlobe } from "./globe/useCesiumGlobe.js";
import { usePlaceNames } from "./globe/usePlaceNames.js";
import { useShapes } from "./globe/useGlobeShapes.js";

// What a pick returns for the app's own markers and named lines (not place names or images).
const isItem = (id) => Boolean(id?.kind) || typeof id?.label === "string";

/** The marker or named line at `position`, looking under a place name that covers it. */
function itemAt(scene, position) {
  const top = scene.pick(position);
  if (!top) return null;
  if (isItem(top.id)) return top.id;
  return scene.drillPick(position, 4).map((p) => p.id).find(isItem) ?? null;
}

const prefersReducedMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/**
 * Clicks and hovering: a marker opens its place, anywhere else on the Earth
 * is a map click (not while drawing); hovering a marker or a labeled line
 * names it.
 */
function useGlobePointer(scene, { drawing, onSelectSite, onSelectPlace, onMapClick, onPointerMove }) {
  const [tip, setTip] = useState(null);
  const drawingRef = useRef(drawing);
  useEffect(() => {
    drawingRef.current = drawing;
  });
  const click = useStableCallback((e) => {
    if (drawingRef.current) return;
    const item = itemAt(scene, e.position);
    if (item?.kind === "site") onSelectSite?.(item.ref);
    else if (item?.kind === "place") onSelectPlace?.(item.ref);
    else {
      const ll = lonLatAt(scene, e.position);
      if (ll) onMapClick?.({ latitude: ll[1], longitude: ll[0] });
    }
  });
  const moved = useStableCallback((ll) => onPointerMove?.(ll ? { lat: ll[1], lon: ll[0] } : null));
  useEffect(() => {
    if (!scene) return undefined;
    const handler = new ScreenSpaceEventHandler(scene.canvas);
    handler.setInputAction(click, ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction((e) => {
      const item = itemAt(scene, e.endPosition);
      const label = typeof item?.label === "string" ? item.label : null;
      if (!drawingRef.current) scene.canvas.style.cursor = item?.kind ? "pointer" : "";
      setTip(label ? { label, x: e.endPosition.x, y: e.endPosition.y } : null);
      moved(lonLatAt(scene, e.endPosition));
    }, ScreenSpaceEventType.MOUSE_MOVE);
    const leave = () => moved(null);
    scene.canvas.addEventListener("mouseleave", leave);
    return () => {
      handler.destroy();
      scene.canvas.removeEventListener("mouseleave", leave);
    };
  }, [scene, click, moved]);
  return tip;
}

/** Flies the camera to a box (no closer than the 2D map would zoom, clear of the evidence card). */
function flyToBox(scene, box, { maxZoom, getFocusPadding, card, immediate = false }) {
  const width = scene.canvas.clientWidth || 1;
  const covered = card?.offsetParent && !card.querySelector(".chain-reopen") && card.closest(".map-canvas")
    ? card.offsetWidth / width : 0;
  // Cesium centers the rectangle. Allow for the controls on both edges
  // of each axis and keep a usable center even during a resize.
  const height = scene.canvas.clientHeight || 1;
  const padding = getFocusPadding?.(width, height);
  const [left, top] = padding?.paddingTopLeft ?? [0, 0];
  const [right, bottom] = padding?.paddingBottomRight ?? [0, 0];
  const [w, s, e, n] = cameraBox(box.split(",").map(Number), {
    minSpan: spanAtZoom(maxZoom, width), covered,
    insetX: Math.max(left, right) / width,
    insetY: Math.max(top, bottom) / height,
  });
  const destination = Rectangle.fromDegrees(w, s, e, n);
  const { camera } = scene;
  const distance = Cartesian3.distance(camera.positionWC, camera.getRectangleCameraCoordinates(destination));
  const small = distance < camera.positionCartographic.height * 1.5;
  camera.cancelFlight();
  camera.flyTo({ destination, duration: immediate || prefersReducedMotion() ? 0 : small ? 0.45 : 1.35 });
}

/** Flies the camera back out to the whole Earth, north up. */
function flyHome(scene, home = GLOBE_HOME, immediate = false) {
  scene.camera.flyTo({
    destination: Cartesian3.fromDegrees(home.lon, home.lat, home.height),
    orientation: { heading: 0, pitch: CesiumMath.toRadians(-90), roll: 0 },
    duration: immediate || prefersReducedMotion() ? 0 : 2,
  });
}

/** Flies to the selection (again when `fitKey` changes); back to the whole Earth when `homeKey` changes. */
function useGlobeCamera(scene, { focusBbox, getFocusPadding, focusMaxZoom, fitKey, homeKey, homeView, obstructionRef, camera, cameraRef, onCamera, fitOnResize }) {
  const box = focusBbox ? focusBbox.join(",") : "";
  const published = useRef(null);
  const manualView = useRef(false);
  const publish = useStableCallback(() => {
    manualView.current = true;
    const frame = cameraRef?.current?.();
    if (!frame || frame.every((v, i) => published.current?.[i] === v)) return;
    published.current = frame;
    onCamera?.(frame);
  });
  useEffect(() => {
    if (!scene || (!box && !camera)) return;
    if (camera?.length === 6) {
      if (published.current === camera) return;
      const [lon, lat, height, heading, pitch, roll] = camera;
      scene.camera.cancelFlight();
      scene.camera.setView({
        destination: Cartesian3.fromDegrees(lon, lat, height),
        orientation: { heading: CesiumMath.toRadians(heading), pitch: CesiumMath.toRadians(pitch), roll: CesiumMath.toRadians(roll) },
      });
      scene.requestRender();
    } else flyToBox(scene, box, { maxZoom: focusMaxZoom, getFocusPadding, card: obstructionRef?.current });
    published.current = camera;
  }, [scene, box, fitKey, focusMaxZoom, getFocusPadding, obstructionRef, camera]);
  useEffect(() => {
    if (!scene || (!box && !fitOnResize) || !cameraRef) return;
    const controls = scene.canvas;
    const degrees = (radians) => +CesiumMath.toDegrees(radians).toFixed(7);
    const capture = () => {
      const { positionCartographic: p, heading, pitch, roll } = scene.camera;
      const frame = [degrees(p.longitude), degrees(p.latitude), +p.height.toFixed(2), degrees(heading), degrees(pitch), degrees(roll)];
      return validCamera(frame, "3d") ? frame : null;
    };
    cameraRef.current = capture;
    let manual = false;
    const start = () => { manual = true; };
    const events = ["pointerdown", "wheel", "keydown"];
    events.forEach((name) => controls?.addEventListener(name, start, { capture: true, passive: true }));
    const unsubscribe = scene.camera.moveEnd.addEventListener(() => {
      if (!manual) return;
      manual = false;
      publish();
    });
    return () => {
      unsubscribe();
      cameraRef.current = null;
      events.forEach((name) => controls?.removeEventListener(name, start, true));
    };
  }, [scene, box, cameraRef, publish, fitOnResize]);
  const shownHome = useRef(homeKey);
  const size = useRef("");
  const fitEarth = useStableCallback((immediate) => {
    if (!fitOnResize) return flyHome(scene, homeView);
    const height = wholeEarthHeight(scene);
    scene.camera.cancelFlight();
    flyHome(scene, { ...(homeView ?? GLOBE_HOME), height }, immediate);
  });
  useEffect(() => {
    if (!scene || shownHome.current === homeKey) return;
    shownHome.current = homeKey;
    if (homeKey != null) fitEarth(false);
  }, [scene, homeKey, fitEarth]);
  useEffect(() => {
    if (!scene || !fitOnResize || camera) return;
    manualView.current = false;
    const canvas = scene.canvas;
    const mark = () => { manualView.current = true; };
    const drag = (e) => { if (e.buttons) mark(); };
    canvas.addEventListener("pointermove", drag);
    canvas.addEventListener("wheel", mark, { passive: true });
    let pending;
    const observer = new ResizeObserver(() => {
      const next = canvas.clientWidth + "/" + canvas.clientHeight;
      if (size.current === next) return;
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        size.current = next;
        if (manualView.current || scene.isDestroyed() || !canvas.clientHeight) return;
        if (box) flyToBox(scene, box, { maxZoom: focusMaxZoom, getFocusPadding, immediate: true });
        else fitEarth(true);
      });
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(pending);
      canvas.removeEventListener("pointermove", drag);
      canvas.removeEventListener("wheel", mark);
    };
  }, [scene, box, fitOnResize, focusMaxZoom, getFocusPadding, fitKey, homeKey, fitEarth, camera]);
  return publish;
}

/** The NISAR images: the coverage heatmap, the selection's pass (or change map), the catalog's tiles, and the hatched gaps. */
function GlobeImages({ globe, heatmap, sceneOverlay, regionLayers, footprintOverlay }) {
  const regionOpacity = regionLayers?.opacity ?? 0.85;
  return (
    <>
      {heatmap && <GlobeImage globe={globe} url={heatmap.url} bbox={heatmap.bbox} opacity={heatmap.opacity ?? 0.8} />}
      {sceneOverlay && <GlobeImage globe={globe} url={sceneOverlay.url} bbox={sceneOverlay.bbox} opacity={sceneOverlay.opacity ?? 1} />}
      {regionLayers?.tiles?.map((tile) => <GlobeRegionTile key={tile.key} globe={globe} tile={tile} opacity={regionOpacity} />)}
      {footprintOverlay && <GlobeImage globe={globe} url={footprintOverlay.url} bbox={footprintOverlay.bbox} />}
    </>
  );
}

/**
 * The 3D globe (CesiumJS), Google Earth-style: the Earth among the stars,
 * which you can spin any way, tilt to the horizon and zoom down to a flat
 * view. It shows the same places, selection, NISAR images and outlines as
 * the 2D map (ChangeMap.jsx), and areas and lines can be drawn on it.
 */
export default function DetailedGlobe({
  overviewCamera,
  renderOverlay,
  cameraHost,
  fitOnResize = false,
  getFocusPadding,
  selectedSiteId,
  selectedPlace,
  namesShown = true,
  onFit,
  statusHost,
  camera,
  cameraRef,
  onCamera,
  sites = [],
  changeTypes = [],
  places = [],
  focusBbox = null,
  focusObstructionRef = null,
  sceneOverlay = null,
  footprintOverlay = null,
  referencePoint = null,
  regionLayers = null,
  studyLayers = null,
  showFocusOutline = true,
  focusMaxZoom = 11,
  fitKey = 0,
  homeKey = 0,
  homeView,
  drawing = null,
  drawHost = null,
  onDrawArea,
  onDrawLine,
  onCancelDraw,
  onSelectSite,
  onSelectPlace,
  onMapClick,
  onUnavailable,
  heatmap = null, // the global coverage heatmap: { url, bbox, opacity }
  orbit = null, // NISAR's computed path (OrbitPanel)
  onPointerMove = null, // ({ lat, lon } | null) as the pointer moves over the Earth
}) {
  const container = useRef(null);
  const globe = useCesiumGlobe(container, onUnavailable, overviewCamera);
  const scene = globe?.widget.scene ?? null;
  usePlaceNames(scene, namesShown);
  const colorOf = Object.fromEntries(changeTypes.map((ct) => [ct.id, ct.color]));
  const overlay = overlayShapes({ outlines: regionLayers?.outlines, lines: studyLayers?.lines, points: studyLayers?.points, referencePoint });
  const points = [...overlay.points, ...markersOf({ sites, places, colorOf, selectedSiteId, selectedPlace, focusBbox })];
  const lines = [...(showFocusOutline ? focusLines(focusBbox) : []), ...overlay.lines];
  useShapes(scene, points, lines);
  const tip = useGlobePointer(scene, { drawing, onSelectSite, onSelectPlace, onMapClick, onPointerMove });
  const publish = useGlobeCamera(scene, { focusBbox, getFocusPadding, focusMaxZoom, fitKey, homeKey, homeView, obstructionRef: focusObstructionRef, camera, cameraRef, onCamera, fitOnResize });
  return (
    <div className="map globe-map" data-testid="globe" data-globe="detailed">
      <div ref={container} className="globe-canvas" />
      {!globe && <div className="map-loading" aria-hidden="true">Loading the globe…</div>}
      {globe && (
        <>
          <GlobeImages globe={globe} heatmap={heatmap} sceneOverlay={sceneOverlay} regionLayers={regionLayers} footprintOverlay={footprintOverlay} />
          <GlobeOrbit scene={scene} orbit={orbit} />
          {renderOverlay?.(scene)}
          <GlobeControls scene={scene} cameraHost={cameraHost} worldFit={fitOnResize && !focusBbox} onFrameChange={publish} reducedMotion={prefersReducedMotion()} statusHost={statusHost} onFit={onFit} fitKey={`${fitKey}/${homeKey}/${focusBbox?.join(",")}`} />
          {drawing === "area" && <GlobeAreaDrawer scene={scene} onDraw={onDrawArea} onCancel={onCancelDraw} host={drawHost} />}
          {drawing === "line" && <GlobeLineDrawer scene={scene} onDraw={onDrawLine} onCancel={onCancelDraw} host={drawHost} />}
        </>
      )}
      {tip && (
        <div className="globe-tooltip" style={{ left: tip.x, top: tip.y }} aria-hidden="true">
          {tip.label}
        </div>
      )}
    </div>
  );
}
