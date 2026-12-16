import { useEffect, useRef } from "react";
import { Globe2, House } from "lucide-react";

import { markersOf } from "../../services/globe.js";
import { useStableCallback } from "../../services/useStableCallback.js";
import { createOverview } from "./overviewScene.js";
import "./overview.css";

export default function OverviewGlobe({
  sites, places, changeTypes = [], onSelectPlace, onSelectSite, onMapClick,
  homeKey, overviewCamera, onUnavailable, onDetail,
}) {
  const canvas = useRef(null);
  const markers = useRef(null);
  const globe = useRef(null);
  const detail = useStableCallback(onDetail);
  const unavailable = useStableCallback(onUnavailable);
  const pick = useStableCallback(({ lon, lat }) => onMapClick?.({ latitude: lat, longitude: lon }));
  const points = markersOf({ sites, places, colorOf: Object.fromEntries(changeTypes.map((c) => [c.id, c.color])) });

  useEffect(() => {
    try {
      globe.current = createOverview(canvas.current, {
        cameraRef: overviewCamera, onPick: pick, onDetail: detail, onUnavailable: unavailable,
      });
    } catch {
      unavailable();
      return;
    }
    return () => {
      globe.current.destroy();
      globe.current = null;
    };
  }, [overviewCamera, pick, detail, unavailable]);

  useEffect(() => {
    globe.current?.markers(points.map((p, i) => ({ ...p, el: markers.current.children[i] })));
  }, [points]);

  useEffect(() => { globe.current?.home(); }, [homeKey]);

  return (
    <div className="map globe-map overview-globe" data-testid="globe" data-globe="overview">
      <canvas ref={canvas} className="globe-canvas" aria-label="Earth overview. Drag to rotate and scroll to zoom in." />
      <div className="map-loading" aria-hidden="true">Loading the globe…</div>
      <div ref={markers} className="overview-markers">
        {points.map((point) => (
          <button
            key={point.kind + point.ref}
            type="button"
            hidden
            aria-label={point.label}
            title={point.label}
            style={{ "--marker": point.color, "--size": point.size + "px" }}
            onClick={() => point.kind === "site" ? onSelectSite?.(point.ref) : onSelectPlace?.(point.ref)}
          />
        ))}
      </div>
      <div className="globe-controls" role="group" aria-label="Globe controls">
        <button type="button" aria-label="Zoom in" onClick={() => globe.current?.zoom(0.75)}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => globe.current?.zoom(1.33)}>−</button>
        <button type="button" aria-label="Show the whole Earth" onClick={() => globe.current?.home()}><House size={16} /></button>
      </div>
      <button type="button" className="btn btn-small btn-secondary overview-detail" onClick={detail} title="Open detailed imagery, tilt controls and place names">
        <Globe2 size={15} aria-hidden="true" /> Detailed globe
      </button>
    </div>
  );
}
