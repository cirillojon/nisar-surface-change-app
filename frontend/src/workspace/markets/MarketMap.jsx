import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import ChangeMap from "../../components/ChangeMap.jsx";
import { assetUrl } from "../../services/api.js";
import { boxRing } from "../../services/globe.js";
import {
  areas,
  countryAt,
  countryBox,
  countryOutline,
  eventsFor,
  fraction,
  producers,
  productionMask,
  share,
  sourceFor,
} from "./model.js";
import { FlatPins } from "./MarketPins.jsx";

const MarketGlobe = lazy(() => import("./MarketGlobe.jsx"));

// Keep the whole observation between the camera buttons and its map key.
// A manually moved camera keeps the user's framing.
function observationPadding(width, height) {
  // In landscape the key sits beside the image (see the matching container query).
  if (width >= 600 && width >= 2.3 * height) {
    return { paddingTopLeft: [186, 20], paddingBottomRight: [186, 26] };
  }
  return { paddingTopLeft: [60, 62], paddingBottomRight: [24, 82] };
}

export default function MarketMap({
  view,
  open,
  locate,
  fit,
  onUnavailable,
  status,
  again,
  cameraHost,
  highlight,
  onHighlight,
  onCluster,
  children,
}) {
  const { id, event, code, globe, frame, layer, day, panel, allEvents } = view;
  const [missing, setMissing] = useState(null);
  const [note, setNote] = useState("");
  const browsing = panel === "events" && !event && !code;
  const heatmap = useMemo(
    () => (event || browsing ? null : productionMask(id, code, globe)),
    [id, code, globe, event, browsing],
  );
  const bbox = useMemo(() => frame?.box || countryBox(code), [frame, code]);
  const sites = useMemo(() => {
    if (event || code) return [];
    if (panel === "events")
      return eventsFor({ id, panel, allEvents }).map((e) => ({
        id: e.id,
        name: e.title,
        event: e,
        latitude: (e.bbox[1] + e.bbox[3]) / 2,
        longitude: (e.bbox[0] + e.bbox[2]) / 2,
        radius: 6,
      }));
    return producers(id)
      .slice(0, 12)
      .map((c, rank) => ({
        id: c,
        leader: rank === 0,
        name: areas[c].name + " · " + share(id, c) + " · " + sourceFor(id)[2],
        latitude: areas[c].center[1],
        longitude: areas[c].center[0],
        radius: 3.5 + 13 * Math.sqrt(fraction(id, c)),
      }));
  }, [id, event, code, panel, allEvents]);
  const pins = {
    sites,
    highlight,
    onHighlight,
    onPick(site, group) {
      if (group.length > 1) onCluster(group);
      else if (site.event) open(site.event);
      else locate(site.id);
    },
  };
  const url =
    event &&
    (layer === "radar"
      ? assetUrl("/api/scenes/" + frame.items[day])
      : "/markets/" + event.id + "-" + layer + "-" + day + ".webp");
  useEffect(() => {
    if (!url) return;
    const image = new Image();
    image.onerror = () => setMissing(url);
    image.src = url;
    return () => {
      image.onerror = null;
    };
  }, [url]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 2800);
    return () => clearTimeout(timer);
  }, [note]);
  const leader = sites[0];
  const outline = useMemo(() => {
    const ring = event ? boxRing(bbox) : countryOutline(code);
    if (!ring) return null;
    return {
      lines: [
        { key: "coverage", color: "#e3e9ff99", weight: 1.35, positions: ring.map(([lon, lat]) => [lat, lon]) },
      ],
    };
  }, [bbox, code, event]);
  const props = {
    homeView: globe && leader ? { lon: leader.longitude, lat: leader.latitude, height: 1.9e7 } : undefined,
    changeTypes: [],
    sites: [],
    heatmap,
    focusBbox: bbox,
    getFocusPadding: event ? observationPadding : undefined,
    fitOnResize: true,
    fitKey: fit,
    homeKey: bbox ? null : [id, panel, allEvents, fit].join("/"),
    showFocusOutline: false,
    focusMaxZoom: 12,
    studyLayers: event && missing === url ? null : outline,
    sceneOverlay:
      url && url !== missing
        ? { url, bbox, opacity: ["rain", "heat", "moisture"].includes(layer) ? 0.76 : 1 }
        : null,
    onMapClick: (point) => {
      if (event) return;
      const picked = countryAt(point);
      if (picked) locate(picked);
      else setNote("No mapped country here. Try a marker or Location.");
    },
  };
  return (
    <div className="map-canvas" data-market-layer={event ? "observation" : code ? "region" : "world"}>
      {globe ? (
        <Suspense fallback={<div className="map-loading">Loading globe…</div>}>
          <MarketGlobe
            {...props}
            pins={pins}
            onUnavailable={onUnavailable}
            statusHost={status}
            cameraHost={cameraHost}
            onFit={again}
          />
        </Suspense>
      ) : (
        <ChangeMap {...props} basemap="imagery" onFit={again}>
          <FlatPins {...pins} />
        </ChangeMap>
      )}
      {children}
      {((missing && missing === url) || note) && (
        <div className="map-loading" role="status">
          {note || "Image unavailable · background map only"}
        </div>
      )}
    </div>
  );
}
