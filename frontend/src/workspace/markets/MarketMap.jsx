import borders from "./boundaries.json";
import { routeHome } from "./deskModel.js";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import ChangeMap from "../../components/ChangeMap.jsx";
import { assetUrl } from "../../services/api.js";
import { boxRing } from "../../services/globe.js";
import {
  areas,
  countryAt,
  countryBox,
  countryOutline,
  eventsFor,
  productionMask,
  productionFor,
} from "./model.js";
import { buyersFor, connection, linkHome, pct, ranking, signed } from "./intelligence.js";
import { FlatPins } from "./MarketPins.jsx";

const backdrop = Object.fromEntries(Object.keys(borders).map((code) => [code, 0.006]));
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
  explore,
  camera,
  onCamera,
  fit,
  onUnavailable,
  status,
  again,
  cameraHost,
  highlight,
  onHighlight,
  onCluster,
  onDetails,
  children,
}) {
  const { id, event, code, globe, frame, layer, day, panel, allEvents } = view;
  const { lens, buyer, node, nodes, order, extra, records, product, destination } = view;
  const { series, sourceFor, share, producers, fraction } = useMemo(
    () => productionFor(records),
    [records],
  );
  const cameraRef = useRef(null);
  const rows = useMemo(
    () => (["trade", "output", "exports"].includes(lens) ? ranking(id, lens, records) : null),
    [id, lens, records],
  );
  const [missing, setMissing] = useState(null);
  const [note, setNote] = useState("");
  const browsing = panel === "events" && !event && !code;
  const exposureNodes = lens === "exposure" ? nodes : null;
  const focusCode = node?.code;
  const sampleSelected = Boolean(node);
  const heatmap = useMemo(
    () =>
      lens === "desk" && !sampleSelected
        ? productionMask(id, "", globe, backdrop)
        : lens === "exposure"
          ? productionMask(
              id,
              null,
              globe,
              Object.fromEntries(exposureNodes.map((n) => [n.code, n.value / 100])),
              focusCode,
            )
          : ["hazards", "greenness"].includes(lens)
            ? { ...productionMask(id, "area", globe), opacity: sampleSelected ? 0.32 : 0.57 }
            : event || browsing || (lens && !rows && lens !== "releases")
              ? null
              : productionMask(
                  id,
                  code,
                  globe,
                  rows && Object.fromEntries(rows.map((r) => [r.code, r.share])),
                  buyer,
                  series,
                ),
    [id, code, globe, event, browsing, lens, rows, buyer, exposureNodes, focusCode, sampleSelected, series],
  );
  const bbox = useMemo(() => {
    if (lens === "desk" && !destination) {
      if (view.focus === "journey" && !node) return [-101, 25, -82, 46];
      if (view.focus === "powerMap" || view.focus === "refineries")
        return node ? [node.lon - 2, node.lat - 1.6, node.lon + 2, node.lat + 1.6] : [-126, 24, -66, 50];
      if (node?.label === "In headline") return countryBox(node.code);
      if (node?.group) return [node.lon - 6, node.lat - 4, node.lon + 6, node.lat + 4];
    }
    if (lens === "storage") return countryBox("USA");
    if (lens === "exposure" || (destination && globe)) return null;
    if (destination) {
      const [u, v] = areas[destination].center;
      const x = u + 360 * Math.round((node.lon - u) / 360);
      return [
        Math.min(x, node.lon) - 8,
        Math.min(v, node.lat) - 10,
        Math.max(x, node.lon) + 8,
        Math.min(85, Math.max(v, node.lat) + 18),
      ];
    }
    if (lens === "hazards" && node) {
      const lines = node.lines.flat();
      const x = lines.map((p) => p[1]),
        y = lines.map((p) => p[0]);
      if (Math.max(...x) - Math.min(...x) < 145)
        return [Math.min(...x) - 1, Math.min(...y) - 1, Math.max(...x) + 1, Math.max(...y) + 1];
    }
    if (node && ["retail", "crude"].includes(lens)) return countryBox(node.code);
    if (
      !node &&
      nodes.length &&
      ["mining", "mills_now", "fields", "cash", "pipes", "shipments"].includes(lens)
    ) {
      const x = nodes.map((n) => n.lon),
        y = nodes.map((n) => n.lat);
      return [Math.min(...x) - 1, Math.min(...y) - 1, Math.max(...x) + 1, Math.max(...y) + 1];
    }
    if (node && lens === "greenness")
      return [node.lon - 2.9, node.lat - 2.2, node.lon + 2.9, node.lat + 2.2];
    if (node) return [node.lon - 1.5, node.lat - 1.2, node.lon + 1.5, node.lat + 1.2];
    if (code && lens === "trade") {
      if (!buyer) return null;
      const [[x, y], [u, v]] = [areas[code].center, areas[buyer].center];
      const end = Math.abs(x - u) > 180 ? u + (u < x ? 360 : -360) : u;
      if (globe && Math.hypot(x - end, y - v) > 86) return null;
      return [
        Math.min(x, end) - 8,
        Math.min(y, v) - 9,
        Math.max(x, end) + 8,
        Math.min(85, Math.max(y, v) + 19),
      ];
    }
    return frame?.box || countryBox(code);
  }, [frame, code, lens, node, buyer, globe, nodes, destination, view.focus]);
  const sites = useMemo(() => {
    if (extra && lens !== "releases") {
      const list =
        lens === "desk" && view.focus === "journey" && !destination
          ? nodes.slice(0, 5)
          : node
            ? [node]
            : lens === "exposure"
              ? nodes.filter((n, i) => i < 12 || n.key === highlight)
              : nodes;
      const dots = list.map((p, i) => ({
        id: p.key,
        leader: node ? node.key === p.key : i === 0,
        name: p.name + " · " + p.label,
        latitude: p.lat,
        longitude: p.lon,
        point: true,
        radius: node ? 8 : 6,
      }));
      if (destination) {
        const [lon, lat] = areas[destination].center;
        dots[0].leader = false;
        if (node.destination && areas[node.code]) dots[0].name = areas[node.code].name + " · origin";
        dots.unshift({
          id: destination,
          leader: true,
          end: true,
          name: areas[destination].name + " · " + node.label,
          latitude: lat,
          longitude: globe ? lon : lon + 360 * Math.round((node.lon - lon) / 360),
          radius: 7,
        });
      }
      if (lens === "exposure" && node) {
        dots[0].below = true;
        for (const { origin, share } of node.parts) {
          if (share == null) continue;
          const [lon, lat] = areas[origin].center;
          dots.push({
            id: origin,
            origin: true,
            name: areas[origin].name + " · " + pct(share),
            latitude: lat,
            longitude: globe ? lon : lon + 360 * Math.round((node.lon - lon) / 360),
            radius: 6,
          });
        }
      }
      return dots;
    }
    if (nodes.length)
      return (node ? [node] : nodes).map((p, i) => ({
        id: p.key,
        leader: i === 0,
        name: p.name + " · " + signed(p.diff) + "% " + (lens === "ports" ? "exports" : "rain"),
        radius: p.diff <= -50 ? 9 : 6,
        latitude: p.lat,
        longitude: p.lon,
        point: true,
      }));
    if (rows) {
      if (code && lens !== "trade") return [];
      const pin = (c, label, leader, radius) => ({
        id: c,
        longitude: areas[c].center[0],
        latitude: areas[c].center[1],
        name: areas[c].name + " · " + label,
        leader,
        radius,
      });
      if (code) {
        const origin = pin(code, "Origin", !buyer, 8);
        if (buyer) {
          const target = pin(buyer, pct(product.buyers[code][buyer][1]) + " of import value", true, 8);
          if (!globe) target.longitude += 360 * Math.round((origin.longitude - target.longitude) / 360);
          return [target, origin];
        }
        return [
          origin,
          ...buyersFor(id, code, order, records)
            .slice(0, 10)
            .map((r) => pin(r.buyer, pct(r.percent) + " of import value", false, 5)),
        ];
      }
      return rows
        .slice(0, 12)
        .map((r, i) => pin(r.code, pct(r.share * 100), i === 0, 4 + 12 * Math.sqrt(r.share)));
    }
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
  }, [
    id,
    event,
    code,
    panel,
    allEvents,
    rows,
    lens,
    nodes,
    node,
    buyer,
    order,
    globe,
    extra,
    records,
    product,
    highlight,
    destination,
    sourceFor,
    view.focus,
    share,
    producers,
    fraction,
  ]);
  const pins = {
    sites,
    highlight,
    onHighlight,
    onPick(site, group) {
      if (group.length > 1) onCluster(group);
      else if (site.event) open(site.event);
      else if (lens === "desk") {
        const target = nodes.find((n) => n.key === site.id);
        if (view.focus === "journey") {
          explore({ point: site.end || site.id === view.point ? null : site.id });
        } else if (target && site.id !== view.focus) {
          explore({
            desk: view.desk,
            focus: site.id,
            commodity: target.id || id,
            point: null,
            date: null,
            q: null,
            sub: null,
          });
        } else onDetails();
      } else if (site.end) explore({ buyer: null });
      else if (site.origin) explore({ lens: "trade", country: site.id, buyer: node.code });
      else if (site.point) explore({ point: site.id });
      else if (lens === "trade") {
        if (!code) explore({ country: site.id });
        else if (site.id === code || site.id === buyer) explore({ buyer: null });
        else explore({ buyer: site.id });
      } else if (rows) explore({ country: site.id });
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
    if (destination)
      return { lines: connection(node.code || "USA", destination, globe, [node.lon, node.lat]) };
    if (lens === "desk" && view.focus === "journey")
      return {
        lines: [
          {
            key: "mississippi",
            color: "#efc288",
            weight: 2.3,
            positions: nodes.slice(0, 5).map((n) => [n.lat, n.lon]),
          },
        ],
      };
    if (lens === "exposure" && node)
      return {
        lines: node.parts.flatMap(({ origin, share }) =>
          share == null
            ? []
            : connection(node.code, origin, globe).map((line) => ({ ...line, key: origin + line.key })),
        ),
      };
    if (lens === "hazards" && node)
      return {
        lines: node.lines.map((positions, i) => ({
          key: node.key + i,
          positions,
          color: "#f8b484",
          weight: 2,
        })),
      };
    if (buyer) return { lines: connection(code, buyer, globe) };
    const ring = event ? boxRing(bbox) : countryOutline(code);
    if (!ring) return null;
    return {
      lines: [
        {
          key: "coverage",
          color: "#e3e9ff99",
          weight: 1.35,
          positions: ring.map(([lon, lat]) => [lat, lon]),
        },
      ],
    };
  }, [bbox, code, event, buyer, globe, lens, node, destination, view.focus, nodes]);
  const props = {
    homeView:
      globe && destination
        ? lens === "desk"
          ? routeHome([node.lon, node.lat], areas[destination].center)
          : linkHome("USA", destination)
        : globe && buyer
          ? linkHome(code, buyer)
          : globe && leader
            ? { lon: leader.longitude, lat: leader.latitude, height: 1.9e7 }
            : undefined,
    camera,
    cameraRef,
    onCamera,
    changeTypes: [],
    sites: [],
    heatmap,
    focusBbox: bbox,
    getFocusPadding: event ? observationPadding : undefined,
    fitOnResize: true,
    fitKey: fit,
    homeKey:
      bbox || camera
        ? null
        : [
            id,
            panel,
            allEvents,
            lens,
            code,
            buyer,
            destination,
            node?.key,
            extra?.origins?.join(),
            fit,
          ].join("/"),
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
      if (picked && lens === "trade") {
        if (code && product.buyers[code]?.[picked]) explore({ buyer: picked });
        else explore({ country: picked, buyer: null });
      } else if (lens === "desk" && view.focus === "journey" && picked === "USA") explore({ point: null });
      else if (picked && (nodes.length || (extra && lens !== "releases"))) {
        const match = nodes.find((n) => n.code === picked);
        if (match && lens === "desk" && view.focus !== "journey") {
          if (match.key === view.focus) onDetails();
          else
            explore({
              focus: match.key,
              commodity: match.id || id,
              point: null,
              date: null,
              sub: null,
              q: null,
            });
        } else if (match) explore({ point: match.key });
        else setNote("No sampled location here. Try a marker.");
      } else if (picked && rows) explore({ country: picked });
      else if (picked) locate(picked);
      else setNote("No mapped country here. Try a marker or Location.");
    },
  };
  return (
    <div
      className="map-canvas"
      data-market-layer={lens || (event ? "observation" : code ? "region" : "world")}
    >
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
