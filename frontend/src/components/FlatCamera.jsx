import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";

function capture(map) {
  const { lng, lat } = map.getCenter().wrap();
  return [+lng.toFixed(7), +lat.toFixed(7), map.getZoom()];
}

/** Record gestures only, once they settle. Automatic fit, resize and tour
 * movements must never dirty the shared link or enter map history. */
export default function FlatCamera({ camera, onCamera, cameraRef, bbox }) {
  const map = useMap();
  const last = useRef(null);
  const active = bbox?.join(",") || (onCamera && "world");
  useEffect(() => {
    if (!cameraRef || !active) return;
    cameraRef.current = () => capture(map);
    return () => { cameraRef.current = null; };
  }, [map, cameraRef, active]);

  useEffect(() => {
    if (camera?.length !== 3) {
      last.current = null;
      return;
    }
    const restore = () => {
      const [lon, lat, zoom] = camera;
      // setView already cancels a flight. stop() can additionally schedule
      // a zoom snap that restores the old center after this frame.
      map.setView([lat, lon], zoom, { animate: false, reset: true });
    };
    if (camera !== last.current) restore();
    last.current = camera;
    // Leaflet's automatic pan corrects a resize to the nearest whole
    // pixel. Keep the intended center if the dock changes height.
    map.on("resize", restore);
    return () => { map.off("resize", restore); };
  }, [map, camera]);

  useEffect(() => {
    if (!active || !onCamera) return;
    let gesture = false;
    const start = () => { gesture = true; };
    const done = () => {
      if (!gesture) return;
      gesture = false;
      const frame = capture(map);
      if (frame.every((v, i) => last.current?.[i] === v)) return;
      last.current = frame;
      onCamera(frame);
    };
    const controls = map.getContainer();
    const input = (event) => {
      if (event.type === "click" && !event.target.closest(".leaflet-control-zoom, [data-tour='reset-view']")) return;
      if (event.type === "keydown" && !/^(?:Arrow\w+|[+=-])$/.test(event.key)) return;
      start();
    };
    const events = ["wheel", "click", "dblclick", "keydown", "touchmove"];
    for (const event of events) controls.addEventListener(event, input, { capture: true, passive: true });
    map.on("dragstart boxzoomstart", start);
    map.on("moveend", done);
    return () => {
      for (const event of events) controls.removeEventListener(event, input, true);
      map.off("dragstart boxzoomstart", start);
      map.off("moveend", done);
    };
  }, [active, map, onCamera]);
  return null;
}
