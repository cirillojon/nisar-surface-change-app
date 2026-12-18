import events from "./events.json";
import frames from "./frames.json";
import geography from "./production.json";
import boundaries from "./boundaries.json";

export { events };
export function amount(v) {
  return (
    v?.toLocaleString("en-US", { maximumFractionDigits: 4, minimumFractionDigits: v < 100 ? 2 : 0 }) ?? "—"
  );
}
export const { areas, series } = geography;
export const markets = {
  sugar: ["Sugar", "Sugar No. 11", "¢/lb", "Sugar cane"],
  coffee: ["Coffee", "Arabica", "¢/lb", "Green coffee"],
  cocoa: ["Cocoa", "New York cocoa", "$/t", "Cocoa beans"],
  rice: ["Rice", "US rough rice", "$/cwt", "Paddy rice"],
  wheat: ["Wheat", "Chicago SRW", "¢/bu", "Wheat"],
  soybeans: ["Soybeans", "Chicago soybeans", "¢/bu", "Soybeans"],
  palm: ["Palm oil", "Dalian palm oil", "CNY/t", "Oil palm fruit"],
  cotton: ["Cotton", "Cotton No. 2", "¢/lb", "Seed cotton"],
  oil: ["Crude oil", "Brent", "$/bbl", "Oil"],
  gas: ["Natural gas", "Henry Hub", "$/MMBtu", "Natural gas"],
  copper: ["Copper", "COMEX copper", "$/lb", "Mined copper"],
  lithium: ["Lithium", "Guangzhou lithium carbonate", "CNY/t", "Mined lithium"],
};

export const layers = {
  fires: ["Fires", "VIIRS · red marks thermal detections, including non-fire sources"],
  visible: ["True color", "VIIRS · NOAA-20, clouds included"],
  moisture: ["Soil moisture", "SMAP L4 · modeled root-zone moisture"],
  rain: ["Rainfall", "GPM IMERG · precipitation rate"],
  heat: ["Surface heat", "MODIS Terra · daytime land surface temperature"],
  radar: [
    "NISAR",
    "NISAR L-band radar · Dark areas can indicate calm water. Purple-blue shows smooth ground, yellow-green vegetation or buildings.",
  ],
  s1: ["Sentinel-1", "Sentinel-1 · radar composite"],
  s2: ["Sentinel-2", "Sentinel-2 · visible light"],
  landsat: ["Landsat", "Landsat · visible light"],
};

export function sourceFor(id, years = geography.years || {}) {
  if (["oil", "gas"].includes(id))
    return ["Energy Institute via OWID", "https://github.com/owid/energy-data", years[id] ?? 2024, "TWh"];
  if (["lithium", "copper"].includes(id))
    return [
      "USGS via OWID",
      "https://ourworldindata.org/grapher/minerals?mineral=" + id,
      years[id] ?? 2025,
      "t",
    ];
  return ["FAOSTAT", "https://www.fao.org/faostat/en/#data/QCL", years[id] ?? 2024, "t"];
}

export function eventCommodity(e, id) {
  return e.goods.includes(id) ? id : e.goods[0];
}

export function eventsFor({ id, code, panel, allEvents }) {
  const list = events.filter((e) =>
    code ? e.iso.includes(code) : (panel === "events" && allEvents) || e.goods.includes(id),
  );
  return panel === "events" ? list.sort((a, b) => b.day.localeCompare(a.day)) : list;
}

export function compactOutput(value) {
  return value.toLocaleString("en-US", {
    notation: "compact",
    compactDisplay: "long",
    maximumFractionDigits: 1,
  });
}

export function producers(id, values = series) {
  return Object.keys(values[id])
    .filter((code) => code !== "WORLD")
    .sort((a, b) => values[id][b] - values[id][a]);
}

export const fraction = (id, code, values = series) => (values[id][code] || 0) / values[id].WORLD;
export function productionFor(records = {}) {
  const values = { ...series },
    years = { ...geography.years };
  for (const [id, row] of Object.entries({ ...records.crops, ...records.energy, ...records.minerals })) {
    values[id] = row.values;
    years[id] = row.year;
  }
  return {
    series: values,
    sourceFor: (id) => sourceFor(id, years),
    producers: (id) => producers(id, values),
    share: (id, c) => share(id, c, values),
    fraction: (id, c) => fraction(id, c, values),
  };
}
export function regionalLayer(id) {
  if (id === "oil") return "Oil fields · 2026";
  if (sourceFor(id)[0] === "FAOSTAT") return "Crop area · 2020";
  return null;
}
export function share(id, code, values = series) {
  const percent = fraction(id, code, values) * 100;
  return percent < 0.1 ? "<0.1%" : percent.toFixed(1) + "%";
}

export function delta(value, base) {
  if (!base || !value) return "—";
  const d = 100 * (value / base - 1);
  return (d > 0 ? "+" : "") + d.toFixed(2) + "%";
}

export const dayNumber = (day) => Date.parse(day + "T00:00:00Z") / 86400000;
export const dateLabel = (day, year = true) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: year ? "numeric" : undefined,
  });

export function quoteTiming(query) {
  if (query.data?.cached || query.isError) return "Saved quote";
  return query.data?.asOf ? "May be delayed" : "Daily close";
}

export function priceOn(points, day) {
  const p = points.findLast(([d]) => d <= day);
  return p && dayNumber(day) - dayNumber(p[0]) <= 7 ? p : null;
}

export function nearestDay(days, requested) {
  const target = dayNumber(requested);
  return days.reduce((a, b) => (Math.abs(dayNumber(b) - target) < Math.abs(dayNumber(a) - target) ? b : a));
}

export function marketView(params) {
  const event = events.find((e) => e.id === params.get("event"));
  const selected = params.get("commodity");
  const id =
    event && !event.goods.includes(selected)
      ? event.goods[0]
      : Object.hasOwn(markets, selected)
        ? selected
        : "sugar";
  const country = params.get("country");
  const code = !event && Object.hasOwn(areas, country) ? country : null;
  const panel = ["locations", "events"].includes(params.get("browse")) ? params.get("browse") : "overview";
  const range = ["1M", "All"].includes(params.get("range")) ? params.get("range") : "1Y";
  const base = {
    event,
    id,
    code,
    panel,
    allEvents: params.get("scope") === "all",
    globe: params.get("view") === "3d",
    range,
    cursor: params.get("date"),
  };
  if (!event) return base;
  const views = frames[event.id];
  const k = params.get("layer");
  const layer = Object.hasOwn(views, k) ? k : event.layer;
  const frame = views[layer];
  const days = Object.keys(frame.items);
  const requested = params.get("date");
  const day = nearestDay(
    days,
    /^\d{4}-\d\d-\d\d$/.test(requested) && Number.isFinite(dayNumber(requested)) ? requested : event.day,
  );
  return { ...base, views, layer, frame, days, day };
}

function inside(lon, lat, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i],
      [u, v] = ring[j];
    if (y > lat !== v > lat && lon < ((u - x) * (lat - y)) / (v - y) + x) hit = !hit;
  }
  return hit;
}

export function countryAt({ latitude, longitude }) {
  const lon = ((((longitude + 180) % 360) + 360) % 360) - 180;
  return Object.keys(boundaries).find((code) =>
    boundaries[code].some(
      ([outer, ...holes]) => inside(lon, latitude, outer) && !holes.some((r) => inside(lon, latitude, r)),
    ),
  );
}

export function countryOutline(code) {
  if (!code) return null;
  const [x, y] = areas[code].center;
  return (
    boundaries[code].map((poly) => poly[0]).find((r) => inside(x, y, r)) ??
    boundaries[code].map((poly) => poly[0]).sort((a, b) => b.length - a.length)[0]
  );
}

export function countryBox(code) {
  const ring = countryOutline(code);
  if (!ring) return null;
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// The globe accepts a geographic texture. Leaflet stretches a Web Mercator
// image, so draw in its native projection to keep the two masks aligned.
export function productionMask(id, selected, globe, shares, buyer, values = series) {
  if (!shares && selected && Object.hasOwn(markets, id) && regionalLayer(id)) {
    const north = globe ? 90 : 85.05112878;
    return {
      url: "/markets/land-" + id + "-" + (globe ? "3d" : "2d") + ".png",
      bbox: [-180, -north, 180, north],
      opacity: 1,
    };
  }
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = globe ? 1024 : 2048;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const maxLat = globe ? 90 : 85.05112878;
  const trade = Boolean(shares && selected);
  for (const code of trade
    ? Object.keys(boundaries)
    : selected
      ? [selected]
      : shares
        ? Object.keys(shares)
        : producers(id, values)) {
    const active = code === selected || code === buyer;
    // Canvas overlays are shared by Leaflet and the globe.
    ctx.fillStyle = code === selected ? "#ffc27f" : "#80acff";
    const weight = Math.sqrt(shares?.[code] ?? fraction(id, code, values));
    ctx.globalAlpha = active ? 0.29 : trade ? 0.065 : 0.04 + 0.64 * weight;
    for (const polygon of boundaries[code]) {
      ctx.beginPath();
      for (const ring of polygon) {
        ring.forEach(([lon, lat], i) => {
          const y = globe
            ? (90 - lat) / 180
            : (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
          ctx[i === 0 ? "moveTo" : "lineTo"](((lon + 180) * 2048) / 360, y * canvas.height);
        });
        ctx.closePath();
      }
      ctx.fill("evenodd");
      if (!selected || trade) {
        ctx.save();
        ctx.globalAlpha = trade ? (active ? 0.7 : 0.17) : 0.28 + 0.6 * weight;
        ctx.strokeStyle = "#b4cdff";
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  return { url: canvas.toDataURL(), bbox: [-180, -maxLat, 180, maxLat], opacity: 1 };
}
