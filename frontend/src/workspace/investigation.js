// A map link is self-contained. The fragment keeps coordinates, evidence and
// optional personal notes out of HTTP requests to the web server. It is public
// to anyone with the link, and treated as untrusted text on the receiving end.
import { workspaceParams } from "./navigation.js";
import { backgrounds } from "./mapTools.js";

const PRODUCTS = ["GCOV", "GUNW", "GOFF", "GSLC", "SME2"];
const LAYERS = ["color", "hh", "hv", "water"];
const MAX_PAYLOAD = 24000;
const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const text = (x, max = 250) => typeof x === "string" && x.length <= max;
const slug = (x) => text(x, 120) && /^[a-z0-9][a-z0-9_-]*$/i.test(x);
const number = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;
const day = (x) => text(x, 10) && /^\d{4}-\d{2}-\d{2}$/.test(x) && x >= "0001-01-01"
  && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;

function box(coords) {
  if (!Array.isArray(coords) || coords.length !== 4) return false;
  const [w, s, e, n] = coords;
  return number(w, -180, 180) && number(e, -180, 180) && number(s, -90, 90) && number(n, -90, 90) && w < e && s < n;
}

// Match app/profiles.py's limits and length formula, retaining the original
// coordinates (the job itself rounds to five decimals).
function profile(points, allowOutOfRangeLine) {
  if (!Array.isArray(points) || points.length < 2 || points.length > 50) return false;
  let km = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!Array.isArray(p) || p.length !== 2 || !number(p[0], -180, 180) || !number(p[1], -85, 85)) return false;
    if (i) {
      const [lon, lat] = points[i - 1];
      const mid = (p[1] + lat) * Math.PI / 360;
      km += Math.hypot((p[0] - lon) * 111.32 * Math.cos(mid), (p[1] - lat) * 110.57);
    }
  }
  return allowOutOfRangeLine || (km >= 1 && km <= 100);
}

function validCatalog(c) {
  return object(c) && PRODUCTS.includes(c.product) && day(c.start) && day(c.end) && c.start <= c.end
    && ["time", "mosaic"].includes(c.mode) && [...LAYERS, "soil_moisture"].includes(c.layer)
    && (c.date == null || (day(c.date) && c.date >= c.start && c.date <= c.end))
    && (c.granuleId == null || text(c.granuleId));
}

// The camera is separate from the measured area. Angles in degrees, height in metres.
export function validCamera(camera, mapView) {
  if (!Array.isArray(camera)) return false;
  const [lon, lat, scale, heading, pitch, roll] = camera;
  if (!number(lon, -180, 180) || !number(lat, -90, 90)) return false;
  return mapView === "3d"
    ? camera.length === 6 && number(scale, 1, 100_000_000) && number(heading, -360, 360)
      && number(pitch, -90, 90) && number(roll, -360, 360)
    : camera.length === 3 && number(scale, 0, 24);
}

// An inspection only has meaning on the two images that produced it.
function validInspection({ inspection: item, mapView, place, site, from, to, layer, catalog }) {
  if (!object(item) || mapView !== "2d" || catalog || !(place || site) || !from || !to || from === to) return false;
  const { mode, cut, point, framed } = item;
  if (mode === "before" || mode === "after" || mode === "swipe") {
    return point == null && framed == null && (cut == null || (mode === "swipe" && Number.isInteger(cut) && number(cut, 0, 100)));
  }
  return Boolean(place) && layer === "change" && (mode === "change" || mode === "counted") && cut == null
    && (framed == null || (framed === true && mode === "counted" && !point))
    && (point == null || (object(point) && number(point.latitude, -90, 90) && number(point.longitude, -180, 180)));
}

export function validInvestigationView(v, { allowOutOfRangeLine = false } = {}) {
  if (!object(v) || [v.site, v.place, v.bbox, v.line].filter((x) => x != null).length !== 1) return false;
  if (v.site != null && !slug(v.site)) return false;
  if (v.place != null && !slug(v.place)) return false;
  if (v.bbox != null && !box(v.bbox)) return false;
  if (v.line != null && !profile(v.line, allowOutOfRangeLine)) return false;
  if (v.mode != null && !["stories", "investigate", "mine"].includes(v.mode)) return false;
  if (v.layer != null && !LAYERS.includes(v.layer) && !(v.place && v.layer === "change")) return false;
  if (v.mapView != null && !["2d", "3d"].includes(v.mapView)) return false;
  if (v.camera != null && !validCamera(v.camera, v.mapView)) return false;
  if (v.inspection != null && !validInspection(v)) return false;
  if (v.basemap != null && (typeof v.basemap !== "string" || !Object.hasOwn(backgrounds, v.basemap))) return false;
  if (v.opacity != null && !number(v.opacity, 0, 1)) return false;
  if (v.product != null && !PRODUCTS.includes(v.product)) return false;
  if (v.motion != null && !(v.line && ["los", "vertical"].includes(v.motion))) return false;
  if (v.catalog != null && (!(v.bbox || v.site) || !validCatalog(v.catalog))) return false;
  if (v.from != null && v.to == null) return false;
  if (v.previewDate != null && !(v.site && v.from && day(v.previewDate) && !v.catalog && !v.inspection)) return false;
  return [v.name, v.label, v.layerLabel].every((x) => x == null || text(x))
    && [v.removeShift, v.drawn, v.clipped, v.evidenceOpen].every((x) => x == null || typeof x === "boolean")
    && [v.from, v.to, v.date].every((x) => x == null || day(x));
}

// Never serialize the whole notebook entry, arbitrary URL keys or local ids.
const pick = (data, keys) => Object.fromEntries(keys.filter((k) => data[k] != null).map((k) => [k, data[k]]));
const VIEW_FIELDS = [
  "mode", "site", "place", "bbox", "line", "name", "label", "drawn", "clipped", "layer", "layerLabel",
  "from", "to", "date", "previewDate", "product", "motion", "mapView", "opacity", "removeShift", "evidenceOpen", "camera", "basemap",
];
const SNAPSHOT_FIELDS = [
  "label", "display", "caption", "source", "start", "end", "date", "mode", "coverage", "quality", "granule",
  "footprint", "passes", "frame", "capturedAt", "correction", "reference", "readings", "comparisonNote", "background",
];

function cleanDraft(draft, includeNotes) {
  if (!validInvestigationView(draft?.view)) return null;
  const view = pick(draft.view, VIEW_FIELDS);
  const { inspection } = draft.view;
  if (inspection) {
    view.inspection = pick(inspection, ["mode", "cut", "framed"]);
    if (inspection.point) view.inspection.point = pick(inspection.point, ["latitude", "longitude"]);
  }
  if (draft.view.catalog) view.catalog = pick(draft.view.catalog, ["product", "start", "end", "mode", "layer", "date", "granuleId"]);
  const snapshot = { view };
  if (draft.evidence != null) {
    if (!object(draft.evidence)) return null;
    const evidence = pick(draft.evidence, SNAPSHOT_FIELDS);
    if (!Object.values(evidence).every((x) => text(x, 2000) || Number.isFinite(x))) return null;
    if (draft.evidence.limits != null) {
      const { limits } = draft.evidence;
      if (!Array.isArray(limits) || limits.length > 12 || !limits.every((x) => text(x, 600))) return null;
      evidence.limits = limits;
    }
    snapshot.evidence = evidence;
  }
  if (includeNotes && draft.notes) {
    if (!text(draft.notes, 4000)) return null;
    snapshot.notes = draft.notes;
  }
  return snapshot;
}

function encode(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (bytes.length > MAX_PAYLOAD * 0.75) return null;
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function mapHash(view) {
  const draft = cleanDraft({ view }, false);
  const payload = draft && encode(draft);
  return payload ? "#map=1." + payload : "";
}

export function readInvestigation(hash) {
  if (!/^#(investigation|map)=/.test(hash)) return null;
  const invalid = { invalid: true };
  if (hash.length > MAX_PAYLOAD + 20) return invalid;
  const match = /^#(investigation|map)=1\.([\w-]+)$/.exec(hash);
  if (!match) return invalid;
  try {
    const [, type, payload] = match;
    const bytes = Uint8Array.from(atob(payload.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const shared = type === "investigation";
    const snapshot = cleanDraft(parsed, shared);
    return snapshot ? { snapshot, shared } : invalid;
  } catch {
    return invalid;
  }
}

export function investigationPath(view, hash = mapHash(view)) {
  const { site, place, from, to, layer, date } = view;
  const params = workspaceParams({
    mode: view.mode ?? "investigate", site, place, date: date ?? to,
    comparison: from && to ? { from, to, layer } : null,
  });
  return "/workspace?" + new URLSearchParams(params) + hash;
}

export function investigationLink(draft, { origin = window.location.origin, includeNotes = false } = {}) {
  const snapshot = cleanDraft(draft, includeNotes);
  if (!snapshot) return null;
  const evidence = snapshot.evidence ?? {};
  snapshot.evidence = { ...evidence, capturedAt: evidence.capturedAt ?? draft.createdAt ?? new Date().toISOString() };
  const payload = encode(snapshot);
  return payload ? origin + investigationPath(snapshot.view, "#investigation=1." + payload) : null;
}

export function mapDescription(view) {
  if (!view) return "Whole world";
  const { catalog, line, bbox, from, to, date } = view;
  return [
    bbox?.join(", "),
    line && `${line.length} points from ${line[0].join(", ")}`,
    catalog?.product ?? view.product,
    catalog && `${catalog.start} to ${catalog.end}`,
    catalog?.mode === "mosaic" ? "Mosaic" : catalog?.date,
    from && to ? `${from} to ${to}` : date ?? to,
    view.previewDate && `Showing ${view.previewDate}`,
    catalog?.layer ?? view.layerLabel ?? view.layer ?? view.motion,
    view.removeShift != null && view.layer === "change" && (view.removeShift ? "Shift removed" : "Raw shift"),
    view.mapView?.toUpperCase(),
    view.basemap && backgrounds[view.basemap]?.[0],
    view.opacity != null && `${Math.round(view.opacity * 100)}% opacity`,
  ].filter(Boolean).join(" · ");
}
