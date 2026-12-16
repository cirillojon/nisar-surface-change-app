import { lineKm, MAX_LINE_KM } from "../services/drawing.js";

// Keep the context layer fixed while the reader steps through the radar record.
export const opticalDate = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);

export const backgrounds = {
  labels: ["Satellite + labels", "Esri · mixed dates"],
  clean: ["Clean satellite", "Esri · mixed dates"],
  streets: ["Streets", "OpenStreetMap"],
  optical: ["True color", "NASA VIIRS · " + opticalDate],
  "optical-labels": ["True color + labels", "NASA VIIRS · " + opticalDate],
};

export function scaleBar(km, width) {
  const unit = 10 ** Math.floor(Math.log10(km || 1));
  const scale = unit * (km >= unit * 5 ? 5 : km >= unit * 2 ? 2 : 1);
  return { distance: distanceText(scale), size: km ? width * scale / km : width };
}

export const coordinateLabel = (lat, lng) => lat.toFixed(4) + ", " + lng.toFixed(4);

// Parse coordinates locally, including pasted decimal pairs from the map footer.
// Never send a malformed numeric pair to an external place search.
export function coordinateQuery(value) {
  const pair = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))°?\s*([NS]?)\s*[,;\s]\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))°?\s*([EW]?)\s*$/i.exec(value);
  if (!pair) return /^[+-]?[.\d]+°?\s*[NS]?\s*[,;]\s*[+\-.\d]/i.test(value) ? { error: true } : null;
  const [, a, ns, b, ew] = pair;
  if ((ns && +a < 0) || (ew && +b < 0) || Math.abs(+a) > 90 || Math.abs(+b) > 180) return { error: true };
  const latitude = +a * (/s/i.test(ns) ? -1 : 1);
  const longitude = +b * (/w/i.test(ew) ? -1 : 1);
  return { name: coordinateLabel(latitude, longitude), label: "Coordinates · search the surrounding area", latitude, longitude };
}

export function localPlaces(data, findings, input) {
  const normalized = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = normalized(input.trim());
  if (q.length < 2) return [];
  const matches = (s) => s && normalized(s).includes(q);
  const sites = [...(data.sites ?? []), ...(data.landChange?.sites ?? []).filter((p) => p.passes?.length)];
  const result = [];
  for (const p of sites) {
    const label = data.storyIndex.get(p.slug)?.title;
    if (matches(p.name) || matches(label)) result.push({ name: p.name, label: label || "NISAR study area", site: p, bbox: p.bbox });
  }
  for (const finding of findings) {
    if (!matches(finding.title) && !matches(finding.view?.name)) continue;
    const v = finding.view ?? {};
    const bbox = v.bbox ?? sites.find((x) => x.slug === (v.site ?? v.place))?.bbox;
    result.push({ name: finding.title, label: ["My findings", v.name, v.to ?? v.date].filter(Boolean).join(" · "), finding, bbox });
  }
  return result.slice(0, 8);
}

export function centerOf(place) {
  if (Number.isFinite(place.latitude) && Number.isFinite(place.longitude)) return [place.latitude, place.longitude];
  if (place.bbox?.length === 4) {
    const [w, s, e, n] = place.bbox;
    return [(s + n) / 2, (w + e) / 2];
  }
  return null;
}

export const distanceText = (km) => km < 1 ? Math.round(km * 1000) + " m" : +km.toFixed(2) + " km";

// The area tool measures exactly the lon/lat rectangle accepted by the catalog.
// Integrate over latitude on the same spherical Earth as the profile tool.
export function measurement(points, box) {
  if (points.length < 2) return { summary: points.length ? (box ? "Pick the opposite corner" : "Pick the next point") : (box ? "Pick the first corner" : "Pick a starting point") };
  const [[lat, lng], [lat2, lng2]] = points;
  const across = points.some((p, i) => i && Math.abs(p[1] - points[i - 1][1]) > 180);
  if (across) return { across, summary: "Choose points on one side of the date line." };
  if (!box) {
    const km = lineKm(points);
    const reason = km > MAX_LINE_KM ? "Profile limit is 100 km" : points.length > 50 ? "Profile limit is 50 points" : null;
    return { summary: distanceText(km), canUse: !reason && km > 0, reason };
  }
  const [w, s, e, n] = [Math.min(lng, lng2), Math.min(lat, lat2), Math.max(lng, lng2), Math.max(lat, lat2)];
  const rad = Math.PI / 180;
  const area = 6371 ** 2 * (e - w) * rad * (Math.sin(n * rad) - Math.sin(s * rad));
  const reason = area <= 0 ? "Pick two opposite corners" : null;
  const summary = area < 1 ? Math.round(area * 1e6).toLocaleString() + " m²" : (+area.toFixed(2)).toLocaleString() + " km²";
  return { summary, bbox: [w,s,e,n], canUse: !reason, reason };
}
