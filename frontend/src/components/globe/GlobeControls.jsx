import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, Scan, X } from "lucide-react";
import { Cartesian2, Cartesian3, HeadingPitchRange, Math as Angle, Matrix4, Transforms } from "cesium";

import { GLOBE_HOME, wholeEarthHeight } from "../../services/globe.js";
import { scaleBar } from "../../workspace/mapTools.js";
import "./camera.css";

function ground(scene, offset = 0) {
  const { clientWidth, clientHeight } = scene.canvas;
  return scene.camera.pickEllipsoid(new Cartesian2(clientWidth / 2 + offset, clientHeight / 2), scene.globe.ellipsoid);
}

// Cesium's camera.pitch is local to the eye. lookAt orbits in the
// east/north/up frame of the target. Using eye angles for the next orbit
// slowly flattens the tilt every time the heading changes.
function targetAngles(scene, center) {
  const { camera } = scene;
  if (!center) return { bearing: camera.heading, pitch: camera.pitch };
  const transform = Transforms.eastNorthUpToFixedFrame(center, scene.globe.ellipsoid);
  const local = Matrix4.inverseTransformation(transform, transform);
  const direction = Matrix4.multiplyByPointAsVector(local, camera.directionWC, new Cartesian3());
  const horizontal = Math.hypot(direction.x, direction.y);
  // A rectangle fit can leave the eye a fraction of a degree off vertical.
  // At that angle the projected viewing ray can point opposite screen-up.
  // Use the top of the image for heading throughout the flat-view range.
  const north = horizontal < Math.sin(Angle.toRadians(2))
    ? Matrix4.multiplyByPointAsVector(local, camera.upWC, new Cartesian3())
    : direction;
  return { bearing: Math.atan2(north.x, north.y), pitch: Math.atan2(direction.z, horizontal) };
}

// A horizontal scale at the target. It is approximate on a tilted globe and
// meaningless if the center is sky.
function readCamera(scene) {
  const center = ground(scene);
  const { bearing, pitch } = targetAngles(scene, center);
  const right = center && ground(scene, 38);
  const bar = right && scaleBar(Cartesian3.distance(center, right) / 500, 76);
  return {
    heading: (360 + Math.round(Angle.toDegrees(bearing))) % 360,
    tilt: Math.max(0, Math.round(90 + Angle.toDegrees(pitch))),
    distance: bar?.distance,
    width: bar && Math.round(bar.size),
  };
}

function useReadout(scene) {
  const [reading, setReading] = useState(() => readCamera(scene));
  useEffect(() => {
    let previous;
    const refresh = () => {
      const view = readCamera(scene);
      if (previous && Object.keys(view).every((k) => view[k] === previous[k])) return;
      previous = view;
      setReading(view);
    };
    return scene.postRender.addEventListener(refresh);
  }, [scene]);
  return reading;
}

export default function GlobeControls({ scene, reducedMotion, onFrameChange, onFit, statusHost, fitKey, cameraHost, worldFit }) {
  const { camera } = scene;
  const { heading, tilt, distance, width } = useReadout(scene);
  const [open, setOpen] = useState(false);
  const compass = useRef(null);
  const group = useRef(null);
  const panelRef = useRef(null);
  const frame = useRef(null);
  const stop = () => cancelAnimationFrame(frame.current);
  useEffect(() => {
    const interrupt = () => {
      cancelAnimationFrame(frame.current);
      camera.cancelFlight();
    };
    const canvas = scene.canvas;
    canvas.addEventListener("pointerdown", interrupt, true);
    canvas.addEventListener("wheel", interrupt, true);
    return () => {
      cancelAnimationFrame(frame.current);
      canvas.removeEventListener("pointerdown", interrupt, true);
      canvas.removeEventListener("wheel", interrupt, true);
    };
  }, [scene, camera, fitKey]);
  const close = () => {
    setOpen(false);
    compass.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    const outside = (event) => { if (!group.current?.contains(event.target) && !panelRef.current?.contains(event.target)) setOpen(false); };
    const escape = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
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

  const zoom = (factor) => {
    stop();
    camera.cancelFlight();
    const height = camera.positionCartographic.height;
    if (factor > 1) camera.zoomOut(height * (factor - 1));
    else camera.zoomIn(height * (1 - factor));
    scene.requestRender();
    onFrameChange();
  };
  const turn = (angles, animate = false) => {
    stop();
    camera.cancelFlight();
    const center = ground(scene);
    const initial = targetAngles(scene, center);
    const { bearing = initial.bearing, pitch = initial.pitch } = angles;
    if (!center) {
      camera.setView({ orientation: { heading: bearing, pitch, roll: 0 } });
      scene.requestRender();
      onFrameChange();
      return;
    }
    const range = Cartesian3.distance(camera.positionWC, center);
    const from = initial.pitch;
    const start = performance.now();
    const update = (now) => {
      const t = animate && !reducedMotion ? Math.max(0, Math.min(1, (now - start) / 220)) : 1;
      const elevation = pitch + (from - pitch) * (1 - t) ** 3;
      camera.lookAt(center, new HeadingPitchRange(bearing, elevation, range));
      // Directly overhead, lookAt uses east as the right vector regardless
      // of bearing. Keep the user's rotation when returning to zero tilt.
      if (Math.abs(Math.cos(elevation)) < Angle.EPSILON5 && bearing) camera.twistRight(bearing);
      camera.lookAtTransform(Matrix4.IDENTITY);
      scene.requestRender();
      if (t < 1) frame.current = requestAnimationFrame(update);
      else onFrameChange();
    };
    update(start);
  };
  const home = () => {
    close();
    stop();
    camera.cancelFlight();
    camera.flyTo({
      destination: Cartesian3.fromDegrees(GLOBE_HOME.lon, GLOBE_HOME.lat, cameraHost ? wholeEarthHeight(scene) : GLOBE_HOME.height),
      orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
      duration: reducedMotion ? 0 : 1.5,
      complete: onFrameChange,
    });
  };
  const tiltName = tilt > 2 ? "Look straight down" : "Tilt view";

  useEffect(() => {
    if (open && cameraHost) panelRef.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [open, cameraHost]);
  const panel = open && <section ref={panelRef} className="camera-panel" aria-label="Camera settings">
      <header><strong>{cameraHost ? "Camera" : "3D globe"}</strong><button type="button" aria-label="Close camera settings" onClick={close}><X size={16} /></button></header>
      {!cameraHost && <p>Smooth globe · No terrain relief</p>}
      <label>Tilt <span>{tilt}°</span>
        <input type="range" aria-label="Tilt" min={0} max={75} value={Math.min(75, tilt)}
          onChange={(e) => turn({ pitch: Angle.toRadians(+e.target.value - 90) })} />
      </label>
      <label>Heading <span>{heading}°</span>
        <input type="range" aria-label="Heading" min={0} max={359} value={heading}
          onChange={(e) => turn({ bearing: Angle.toRadians(+e.target.value) })} />
      </label>
      <div>{cameraHost && <button type="button" className="camera-angle" aria-label={tiltName} onClick={() => turn({ pitch: Angle.toRadians(tilt > 2 ? -90 : -45) })}>{tilt > 2 ? "Top down" : "Tilt 45°"}</button>}
        <button type="button" onClick={() => turn({ bearing: 0 })}>North up</button>
        <button type="button" onClick={home} aria-label="Show the whole Earth">Whole Earth</button></div>
      {!cameraHost && <p>Shift-drag to tilt and turn. Scroll to zoom.</p>}
    </section>;

  return <div className="globe-controls" ref={group} role="group" aria-label="Globe controls">
    <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(0.5)}><Plus size={17} /></button>
    <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(2)}><Minus size={17} /></button>
    {onFit && <button type="button" title={worldFit ? "Fit globe" : "Fit study area"} aria-label={worldFit ? "Fit globe" : "Fit study area"}
      onClick={() => { stop(); onFit(); }}><Scan size={16} /></button>}
    <button type="button" className="tilt-action" title={tiltName} aria-label={tiltName}
      onClick={() => turn({ pitch: Angle.toRadians(tilt > 2 ? -90 : -45) }, true)}>
      <svg width="18" height="13" viewBox="0 0 18 13" aria-hidden="true"><path d={tilt > 2 ? "M3 1h12v11H3z" : "M5 2h8l4 9H1z"} stroke="currentColor" strokeWidth="1.5" fill="none" /></svg>
      {tilt}°
    </button>
    <button type="button" title="Heading and tilt" aria-label="Heading and tilt" ref={compass}
      aria-expanded={open} onClick={() => setOpen(!open)}>
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" style={{ transform: "rotate(" + -heading + "deg)" }}>
        <path className="north-pointer" fill="currentColor" d="M11 1 16 11H6Z" />
        <path fill="currentColor" opacity=".55" d="M11 21 6 11H16Z" />
      </svg>
    </button>
    {panel && (cameraHost ? createPortal(panel, cameraHost) : panel)}
    {statusHost && distance && createPortal(<span className="map-scale" title="Approximate horizontal distance at the center"
      style={{ width }}>{tilt > 2 && "≈ "}{distance}</span>, statusHost)}
  </div>;
}
