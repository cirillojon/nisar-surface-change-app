import { extraLenses, measureView } from "./measures.js";
import supply from "./supply.json";
import baselineTrade from "./trade.json";
import climate from "./conditions.json";
import terminals from "./ports.json";
import positions from "./positioning.json";
import mills from "./mills.json";
import { areas, dayNumber, events, markets, priceOn, productionFor } from "./model.js";

const trade = Object.fromEntries(
  Object.entries(baselineTrade).map(([key, p]) => [key, { year: 2024, ...p }]),
);
export { supply, trade, climate, mills };
export const snapshot = "2026-12-16";
export const pct = (value) =>
  value == null ? "—" : (value > 0 && value < 0.1 ? "<0.1" : value.toFixed(1)) + "%";
export const signed = (n) => (n > 0 ? "+" : "") + n.toFixed(1);
export const changePct = (v, base) => (base ? signed(100 * (v / base - 1)) + "%" : "—");
export const compactValue = (n) =>
  n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const goodsName = {
  sugar: "Centrifugal sugar",
  rice: "Milled rice",
  coffee: "Green coffee",
  palm: "Palm oil",
  cotton: "Cotton lint",
};
export const unit = (id) => (id === "cotton" ? "480 lb bales" : id === "coffee" ? "60 kg bags" : "t");
export const total = (values) => values.reduce((a, b) => a + b, 0);
export const sourceLinks = {
  psd: "https://apps.fas.usda.gov/psdonline/app/index.html#/app/advQuery",
  wasde: "https://www.usda.gov/oce/commodity/wasde/wasde1226.pdf",
  trade: "https://comtradeplus.un.org/",
  cot: "https://www.cftc.gov/MarketReports/CommitmentsofTraders/HistoricalCompressed/index.htm",
  ports: "https://portwatch.imf.org/",
  firms: "https://firms.modaps.eosdis.nasa.gov/map/",
  era: "https://open-meteo.com/en/docs/historical-weather-api",
  drought: "https://drought.emergency.copernicus.eu/",
};
export const revisions = {
  wheat: [827.51, 829.16],
  rice: [533.19, 531.34],
  cotton: [117.48, 115.9],
  soybeans: [442.5, 442.82],
};
export const thresholds = { port: -50, rain: -50 };
export function pointsFor(id, lens, records = {}) {
  const ports = (records.ports || terminals).map((p) => {
    const now = total(p.weekly.slice(-2)) / 14;
    const usual = total(p.weekly.slice(0, -2)) / 70;
    return { ...p, now, usual, diff: 100 * (now / usual - 1) };
  });
  const conditions = (records.conditions || climate).points.map((p, i) => ({
    ...p,
    key: "site" + i,
    diff: 100 * (p.rain / p.usualRain - 1),
  }));
  return (lens === "ports" ? ports : conditions)
    .filter((p) => p.goods.includes(id))
    .sort((a, b) => a.diff - b.diff);
}

export function season(year = 2026) {
  return String(year) + "/" + String(year + 1).slice(-2);
}
export function lenses(id, records = {}) {
  const yy = season(records.supply?.[id]?.[1].year).slice(2);
  const year = records.trade?.[id]?.year ?? trade[id].year;

  return {
    production: "Production",
    ...(supply[id] && { output: "Output · " + yy, exports: "Exports · " + yy }),
    trade: "Trade · " + year,
    ...(pointsFor(id, "conditions").length && { conditions: "Conditions" }),
    ports: "Port activity",
    events: "Event history",
    ...extraLenses(id),
  };
}

export function contextView(base, params, feed = {}) {
  const records = feed.data || {};
  const product = (records.trade || trade)[base.id];
  const key = params.get("lens");
  const lens =
    !base.event &&
    base.panel === "overview" &&
    Object.hasOwn(lenses(base.id), key) &&
    !["events", "production"].includes(key)
      ? key
      : null;
  const extra = measureView(base.id, lens, params, records, product, records.conditions || climate);
  const code = extra || ["conditions", "ports"].includes(lens) ? null : base.code;
  const nodes = extra
    ? extra.nodes
    : lens === "ports" || lens === "conditions"
      ? pointsFor(base.id, lens, records)
      : [];
  const node = nodes.find((n) => n.key === params.get("point"));
  const partner = params.get("buyer");
  const destination = node?.destination || null;
  const buyer =
    lens === "trade" && code && Object.hasOwn(product.buyers[code] || {}, partner) ? partner : null;
  const order = params.get("rank") === "reliance" ? "reliance" : "volume";
  return {
    ...base,
    extra,
    records,
    production: productionFor(records),
    sources: feed.sources || {},
    product,
    quote: params.get("quote"),
    code,
    lens,
    nodes,
    node,
    buyer,
    destination,
    order,
    report: params.get("report"),
    compare: params.get("compare") === "1",
    field: params.get("field") === "cane" ? 0 : 1,
    q: params.get("q")?.slice(0, 100) || "",
  };
}

export function lensPatch(lens, code, point) {
  return {
    lens: lens === "events" || lens === "production" ? null : lens,
    country: code,
    point,
    buyer: null,
    rank: null,
    event: null,
    layer: null,
    browse: lens === "events" ? "events" : null,
    scope: null,
    date: null,
  };
}

export function ranking(id, lens, records = {}) {
  const forecast = (records.supply || supply)[id]?.[1];
  const product = (records.trade || trade)[id];
  const column = lens === "exports" ? 1 : 0;
  const volumes =
    lens === "trade"
      ? product.exports
      : Object.fromEntries(Object.entries(forecast.areas).map(([key, v]) => [key, v[column]]));
  const world = lens === "trade" ? product.total : forecast.world[column];
  return Object.entries(volumes)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([code, value]) => ({ code, value, share: value / world }));
}

export function buyersFor(id, code, order, records = {}) {
  return Object.entries((records.trade || trade)[id].buyers[code] || {})
    .map(([buyer, [usd, percent, tonnes, estimated]]) => ({ buyer, usd, percent, tonnes, estimated }))
    .sort((a, b) =>
      order === "reliance"
        ? b.percent - a.percent || b.usd - a.usd
        : (b.tonnes ?? -1) - (a.tonnes ?? -1) || b.usd - a.usd,
    );
}

export function subject({ id, code, node, buyer, lens, extra, records = {}, destination }) {
  if (destination) return [node.name + " → " + areas[destination].name, node.label + " · 4 weeks"];
  if (extra) return node ? [node.name, node.label + " · " + extra.title] : [extra.title, extra.hint];
  const product = (records.trade || trade)[id];
  if (node)
    return [node.name, signed(node.diff) + "% · " + (lens === "ports" ? "port exports" : "rainfall")];
  if (code && (lens === "exports" || lens === "output")) {
    const c = lens === "exports" ? 1 : 0;
    const data = (records.supply || supply)[id][1];
    return [
      areas[code].name,
      data.areas[code]
        ? pct((100 * data.areas[code][c]) / data.world[c]) +
          " of " +
          lens +
          " · " +
          season(data.year).slice(2)
        : "No separate forecast",
    ];
  }
  if (code)
    return [
      areas[code].name + (buyer ? " → " + areas[buyer].name : ""),
      buyer
        ? pct(product.buyers[code][buyer][1]) + " of import value"
        : product.product + " · " + product.year,
    ];
  return [
    lenses(id, records)[lens],
    lens === "ports"
      ? "14 days vs previous 70"
      : lens === "conditions"
        ? "Rain vs 10-year mean"
        : lens === "trade"
          ? product.product + " · export value"
          : (goodsName[id] || markets[id][0]) + " · USDA",
  ];
}

// A schematic connection. Split at the date line so a Pacific link never
// crosses the whole flat map. No port or actual itinerary is inferred.
export function connection(origin, buyer, globe = true, start) {
  const [ax, ay] = start || areas[origin].center;
  const [bx, by] = areas[buyer].center;
  const dx = ((bx - ax + 540) % 360) - 180;
  const parts = [[]];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const x = globe ? ((ax + t * dx + 540) % 360) - 180 : ax + t * dx;
    const y =
      ay + t * (by - ay) + Math.min(12, Math.abs(dx) * 0.15, 84 - Math.max(ay, by)) * Math.sin(t * Math.PI);
    const last = parts.at(-1).at(-1);
    if (last && Math.abs(x - last[1]) > 180) {
      const edge = Math.sign(last[1]) * 180;
      parts.at(-1).push([y, edge]);
      parts.push([[y, -edge]]);
    }
    parts.at(-1).push([y, x]);
  }
  return parts.map((positions, i) => ({ key: "link-" + i, positions, color: "#efc288", weight: 2.3 }));
}

export function study(points, day, sessions = 1) {
  const base = priceOn(points, day);
  if (!base) return null;
  const index = points.indexOf(base);
  const after = points[index + sessions];
  if (!after || dayNumber(after[0]) - dayNumber(day) > sessions * 3 + 4 || !base[1]) return null;
  const move = 100 * (after[1] / base[1] - 1);
  const prior = [];
  for (let i = index; i >= sessions && prior.length < 60; i--) {
    const [d, v] = points[i],
      [start, price] = points[i - sessions];
    if (price && dayNumber(d) - dayNumber(start) <= sessions * 3 + 4)
      prior.push(Math.abs(100 * (v / price - 1)));
  }
  return { base, after, move, similar: prior.filter((x) => x >= Math.abs(move)).length, n: prior.length };
}

const fold = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
// Keep unreported countries at the end in both directions, with stable alphabetical ties.
export function sortLocations(codes, order, values) {
  return [...codes].sort((a, b) => {
    const byName = areas[a].name.localeCompare(areas[b].name, "en");
    if (order === "az" || order === "za") return order === "az" ? byName : -byName;
    const left = values[a],
      right = values[b];
    if (left == null || right == null) return Number(left == null) - Number(right == null) || byName;
    return (order.endsWith("Asc") ? left - right : right - left) || byName;
  });
}

export function marketSearch(query, fallback) {
  const words = fold(query)
    .split(/\s+/)
    .filter((w) => w && !["in", "of", "from", "the"].includes(w));
  const ids = Object.keys(markets);
  const goods = (id) =>
    fold([id, ...markets[id], id === "oil" ? "crude brent" : "", id === "gas" ? "lng" : ""].join(" "));
  const place = (c) => fold(c + " " + areas[c].name);
  const countries = Object.keys(areas).sort((a, b) => areas[a].name.localeCompare(areas[b].name));
  const direct = countries.filter((c) => words.every((w) => place(c).includes(w)));
  const products = words.length ? ids.filter((id) => words.every((w) => goods(id).includes(w))) : [];
  const combinations = [];
  if (words.length > 1 && !direct.length && !products.length)
    for (const id of ids) {
      const rest = words.filter((w) => !goods(id).includes(w));
      if (rest.length === words.length || !rest.length) continue;
      for (const c of countries) if (rest.every((w) => place(c).includes(w))) combinations.push([id, c]);
    }
  const related = words.length
    ? events.filter((e) => {
        const hay = fold([e.title, e.place, ...e.iso.map(place), ...e.goods.map(goods)].join(" "));
        return words.every((w) => hay.includes(w));
      })
    : [];
  const suggestions = ids.filter((id) => words.some((w) => w.length >= 3 && goods(id).includes(w)));
  return {
    matches: direct,
    products,
    combinations,
    related,
    suggestions: suggestions.length ? suggestions : [fallback],
  };
}

// For long links, a rectangle fit can put both pins behind the globe.
// Favor the buyer and keep the line heading toward the visible horizon.
export function linkHome(origin, buyer) {
  const [x, y] = areas[origin].center,
    [u, v] = areas[buyer].center;
  const dx = ((x - u + 540) % 360) - 180;
  const t = Math.min(0.5, 50 / Math.max(1, Math.hypot(dx, y - v)));
  return { lon: ((u + t * dx + 540) % 360) - 180, lat: v + t * (y - v), height: 1.9e7 };
}

export function releases(id, records = {}) {
  const year = (records.supply || supply)[id]?.[1];
  const cot = (records.positioning || positions)[id];
  const weather = records.conditions || climate;
  const extra = {};
  const track = (label, day) => {
    if (day) extra[label] = day;
  };
  track("WASDE", records.releases?.find((r) => r.values[id])?.day);
  track("EIA", records.storage?.[id]?.day);
  const latest = (rows) =>
    rows
      ?.map((r) => r.series.at(-1)[0])
      .sort()
      .at(-1);
  track("Transits", records.maritime?.[0]?.end);
  if (id === "gas") track("ENTSOG", latest(records.pipes));
  if (id === "oil" || id === "gas") track("Norway", latest(records.fields));
  if (id === "copper") track("Cochilco", latest(records.mining));
  if (id === "sugar") track("MAPA", records.mills_now?.at(-1)?.day);
  if (id === "oil" && records.crude)
    track(
      "JODI",
      Object.values(records.crude)
        .map((r) => r.at(-1)[0])
        .sort()
        .at(-1),
    );
  track("FGIS", records.shipments?.find((r) => r.id === id)?.days.at(-1));
  track("AMS", records.cash?.find((r) => r.id === id)?.day);
  track(
    "MODIS",
    pointsFor(id, "conditions", records)
      .map((p) => records.greenness?.[p.key]?.at(-1)?.[0])
      .filter(Boolean)
      .sort()
      .at(-1),
  );
  track(
    "WFP",
    records.retail
      ?.filter((p) => p.id === id)
      .map((r) => r.series.at(-1)[0])
      .sort()
      .at(-1),
  );
  return {
    ...extra,
    ...(cot && { CFTC: cot.day }),
    ...(year && {
      USDA: (year.published_year ?? year.year ?? 2026) + "-" + String(year.month).padStart(2, "0"),
    }),
    ...(pointsFor(id, "conditions").length ? { ERA5: weather.end, FIRMS: weather.fireend } : {}),
    PortWatch: pointsFor(id, "ports", records)[0]?.end,
  };
}
