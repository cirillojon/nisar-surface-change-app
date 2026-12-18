import { areas, markets } from "./model.js";

export const desks = {
  world: "World",
  briefing: "Briefing",
  markets: "Markets",
  explore: "Explore",
  following: "Following",
};
export const themes = {
  china: [
    "Chinese agricultural demand",
    "soybeans",
    ["soybeans", "wheat"],
    ["ADM", "BG", "DE", "DBA"],
    ["journey", "chinaFlow", "brazil", "book", "spread"],
  ],
  copper: [
    "Global copper supply",
    "copper",
    ["copper"],
    ["BHP", "RIO", "FCX", "COPX"],
    ["escondida", "mine", "strike"],
  ],
  europe: [
    "European energy security",
    "gas",
    ["gas", "oil"],
    ["EQNR", "LNG", "UNG"],
    ["pipeline", "troll", "trollGas", "chokepoint1", "freeport", "gasStocks"],
  ],
  food: [
    "US food inflation",
    "wheat",
    ["food", "wheat", "soybeans", "rice", "sugar", "coffee"],
    ["ADM", "BG", "DBA"],
    ["CUSR0000SAF11", "CPIAUCSL", "wheatFlow", "journey"],
  ],
  minerals: [
    "Critical minerals",
    "lithium",
    ["lithium", "copper"],
    ["ALB", "BHP", "RIO", "FCX", "COPX"],
    ["mine", "escondida", "strike"],
  ],
  chips: [
    "Semiconductor supply chains",
    "copper",
    ["chips", "copper"],
    ["TSM", "NVDA", "INTC", "SOXX", "SMH"],
    ["fab", "chokepoint11", "escondida", "load-AZPS"],
  ],
  power: [
    "AI infrastructure & electricity",
    "gas",
    ["power", "chips", "gas"],
    ["MSFT", "CEG", "NVDA", "TSM"],
    ["crane", "load-PJM", "powerMap", "load-ERCO", "gasStocks"],
  ],
  shipping: [
    "Global shipping disruptions",
    "oil",
    ["shipping", "oil", "gas", "wheat", "soybeans"],
    ["LNG", "XOM", "CVX", "BG"],
    ["chokepoint1", "chokepoint2", "chokepoint6", "ocean", "barge", "lock", "lowWater", "refinery-3"],
  ],
};
export const instruments = {
  BHP: ["BHP Group", "copper"],
  RIO: ["Rio Tinto", "copper"],
  FCX: ["Freeport-McMoRan", "copper"],
  ALB: ["Albemarle", "lithium"],
  ADM: ["Archer-Daniels-Midland", "soybeans"],
  BG: ["Bunge", "soybeans"],
  DE: ["Deere", "soybeans"],
  XOM: ["ExxonMobil", "oil"],
  CVX: ["Chevron", "oil"],
  OXY: ["Occidental Petroleum", "oil"],
  LNG: ["Cheniere Energy", "gas"],
  EQNR: ["Equinor", "gas"],
  CEG: ["Constellation Energy", "gas"],
  MSFT: ["Microsoft", "gas"],
  NVDA: ["NVIDIA", "copper"],
  TSM: ["Taiwan Semiconductor", "copper"],
  INTC: ["Intel", "copper"],
  "BRK-B": ["Berkshire Hathaway", "oil"],
  SPY: ["S&P 500", "", true],
  QQQ: ["Nasdaq 100", "", true],
  SOXX: ["iShares Semiconductor", "copper", true],
  SMH: ["VanEck Semiconductor", "copper", true],
  XLE: ["Energy Select Sector", "oil", true],
  DBA: ["Invesco Agriculture", "soybeans", true],
  COPX: ["Global X Copper Miners", "copper", true],
  UUP: ["US Dollar Bullish", "", true],
  GLD: ["Gold Shares", "", true],
  USO: ["United States Oil", "oil", true],
  UNG: ["United States Natural Gas", "gas", true],
};
export const macro = {
  CUSR0000SAF11: ["Food at home CPI", "Index"],
  CPIAUCSL: ["US consumer prices", "Index"],
  DGS2: ["2-year Treasury", "%"],
  DGS10: ["10-year Treasury", "%"],
  DTWEXBGS: ["Trade-weighted dollar", "Index"],
  DFF: ["Effective fed funds", "%"],
  T10YIE: ["10-year breakeven", "%"],
  VIX: ["S&P 500 volatility", "VIX"],
  OVX: ["USO oil fund volatility", "OVX"],
  GVZ: ["Gold ETF volatility", "GVZ"],
};
export const annualSeries = new Set(["CUSR0000SAF11", "CPIAUCSL"]);
export function priorReading(key, series, i = series?.length - 1) {
  if (!series?.[i] || i < 1) return undefined;
  if (!annualSeries.has(key)) return series[i - 1][1];
  const day = series[i][0];
  const month = String(Number(day.slice(0, 4)) - 1) + day.slice(4, 7);
  return series.find(([d]) => d.startsWith(month))?.[1];
}

export const grids = {
  PJM: ["Mid-Atlantic", 40, -78],
  MISO: ["Midcontinent", 43, -93],
  ERCO: ["Texas", 31.4, -99.2],
  CISO: ["California", 36.9, -120],
  NYIS: ["New York", 43, -75.3],
  ISNE: ["New England", 43.9, -71.4],
  SWPP: ["Southwest Power Pool", 36.8, -98.1],
  TVA: ["Tennessee Valley", 35.7, -86.5],
  AZPS: ["Arizona Public Service", 34.1, -111.6],
  FPL: ["Florida Power & Light", 27.4, -81.1],
};
export const pads = {
  1: ["East Coast", 38.6, -76.3],
  2: ["Midwest", 41.5, -89.2],
  3: ["Gulf Coast", 29.6, -94.6],
  4: ["Rocky Mountain", 42, -108],
  5: ["West Coast", 34.5, -118.5],
};
export const sources = {
  sales: ["USDA export sales", "https://www.ams.usda.gov/services/transportation-analysis/gtr-datasets"],
  freight: [
    "USDA Grain Transportation Report",
    "https://www.ams.usda.gov/services/transportation-analysis/gtr-datasets",
  ],
  inspections: ["USDA FGIS", "https://agtransport.usda.gov/d/sruw-w49i"],
  corridor: ["USDA AMS bids", "https://agtransport.usda.gov/d/an4w-mnp7"],
  brazil: ["Brazil Comex Stat · HS 1201", "https://comexstat.mdic.gov.br/en/geral"],
  river: ["USGS · St. Louis", "https://waterdata.usgs.gov/monitoring-location/USGS-07010000/"],
  memphis: ["NOAA · Memphis", "https://water.noaa.gov/gauges/memt1"],
  refining: ["EIA refinery operations", "https://www.eia.gov/dnav/pet/pet_pnp_wiup_dcu_nus_w.htm"],
  grid: ["EIA-930 grid demand", "https://www.eia.gov/electricity/gridmonitor/"],
  generation: ["EIA-860M generators", "https://www.eia.gov/electricity/data/eia860m/"],
  mining: ["Cochilco", "https://www.cochilco.cl/"],
  storage: ["EIA inventories", "https://www.eia.gov/"],
  ports: ["IMF PortWatch", "https://portwatch.imf.org/"],
  maritime: ["IMF PortWatch", "https://portwatch.imf.org/"],
  fields: [
    "Norwegian Offshore Directorate",
    "https://factpages.sodir.no/en/field/TableView/Production/Saleable/Monthly",
  ],
  pipes: ["ENTSOG", "https://transparency.entsog.eu/"],
  holdings: ["EDGAR · 13F.info", "https://13f.info/manager/0001067983-berkshire-hathaway-inc"],
  macro: ["FRED", "https://fred.stlouisfed.org/"],
  volatility: ["Cboe", "https://www.cboe.com/tradable_products/vix/vix_historical_data/"],
  headlines: ["Google News", "https://news.google.com/"],
  gdelt: ["GDELT GKG", "https://www.gdeltproject.org/"],
  policy: ["WTO restrictions", "https://qr.wto.org/en/qrs"],
  harvest: ["USDA crop progress", "https://esmis.nal.usda.gov/publication/crop-progress"],
  securities: ["Stocks & funds", "https://finance.yahoo.com/"],
  strips: ["Futures by month", "https://finance.yahoo.com/commodities/"],
  filings: ["SEC filings", "https://www.sec.gov/search-filings"],
};
export const assets = {
  aurora: {
    name: "Valero Aurora",
    label: "Ethanol plant · South Dakota",
    lat: 44.28,
    lon: -96.69,
    code: "USA",
    id: "oil",
    materials: ["corn", "ethanol"],
    companies: { VLO: "Operator" },
    note: "Valero reports annual capacity of 52 million bushels of corn and 150 million gallons of ethanol at this plant. Capacity differs from actual output.",
    url: "https://www.valero.com/about/locations/aurora-plant",
    links: [],
  },
  escondida: {
    name: "Escondida",
    label: "Copper mine",
    lat: -24.27,
    lon: -69.08,
    code: "CHL",
    id: "copper",
    companies: { BHP: "57.5% · operator", RIO: "30% · owner" },
    note: "JECO owns 10% and JECO 2 owns 2.5%. Mine ownership measures an asset stake. It does not measure the share of earnings.",
    url: "https://www.bhp.com/-/media/documents/investors/annual-reports/2026/bhpform20f2026.pdf#page=26",
    links: ["mine", "strike"],
  },
  crane: {
    name: "Crane Clean Energy Center",
    label: "Pennsylvania",
    lat: 40.153,
    lon: -76.725,
    code: "USA",
    id: "gas",
    companies: { CEG: "Project developer", MSFT: "Power purchaser" },
    note: "In September 2024 Constellation announced a 20-year power agreement with Microsoft to support reopening Three Mile Island Unit 1. PJM demand includes every sector.",
    url: "https://www.constellationenergy.com/news/2024/Constellation-to-Launch-Crane-Clean-Energy-Center-Restoring-Jobs-and-Carbon-Free-Power-to-The-Grid.html",
    links: ["load-PJM", "powerMap"],
  },
  fab: {
    name: "TSMC Arizona",
    label: "Phoenix · wafer fabs",
    lat: 33.8,
    lon: -112.16,
    code: "USA",
    id: "copper",
    companies: { TSM: "Fab operator" },
    note: "A semiconductor manufacturing site in north Phoenix. Area electricity use and copper prices are context only. Neither measures this site's consumption.",
    url: "https://www.tsmc.com/english/aboutTSMC/TSMC_Fabs",
    links: ["load-AZPS", "powerMap"],
  },
  troll: {
    name: "Troll",
    label: "North Sea field",
    lat: 60.65,
    lon: 3.72,
    code: "NOR",
    id: "gas",
    companies: { EQNR: "Field operator" },
    note: "Troll produces gas and oil offshore Norway. Regional pipeline readings cover multiple fields.",
    url: "https://www.equinor.com/energy/troll",
    links: ["pipeline"],
  },
};
export const history = {
  lowWater: {
    name: "Mississippi low water",
    day: "2022-10-11",
    label: "Grain freight",
    lat: 38.63,
    lon: -90.18,
    id: "soybeans",
    note: "St. Louis spot freight reached about $106 per ton that week as low water constrained barge traffic. Compare the inland and export bids in that same period.",
    url: "https://farmdocdaily.illinois.edu/wp-content/uploads/2022/11/fdd110222.pdf",
    links: ["barge", "spread", "journey"],
  },
  freeport: {
    name: "Freeport LNG shutdown",
    day: "2022-06-08",
    label: "Texas Gulf Coast",
    lat: 28.94,
    lon: -95.31,
    id: "gas",
    note: "EIA estimated that the shutdown removed 2 Bcf/day of US export capacity. The next day Henry Hub spot fell $1.27 to $8.16 per MMBtu. The chart shows futures.",
    url: "https://www.eia.gov/todayinenergy/detail.php?id=53079",
    links: ["gasStocks", "pipeline"],
  },
  strike: {
    name: "Escondida strike suspended",
    day: "2024-08-16",
    label: "Chile · copper",
    lat: -24.27,
    lon: -69.08,
    id: "copper",
    note: "Compare copper and the two listed mine owners around the end of the August strike. Other events can move all three prices.",
    links: ["escondida", "BHP", "RIO"],
  },
};
export const journey = [
  ["iowa", "Iowa", "Harvest & crop health", 42, -93.7],
  ["cash", "Illinois", "Cash vs futures", 40.3, -89.1],
  ["stl", "St. Louis", "Gauge & barge rate", 38.629, -90.18],
  ["memphis", "Memphis", "River outlook", 35.14, -90.06],
  ["gulf", "Louisiana Gulf", "Terminal spread", 29.86, -90.02],
  ["chinaRoute", "China", "US export inspections", 35, 105],
  ["brazilRoute", "Brazil", "Exports to China", -14, -51],
].map(([key, name, label, lat, lon]) => ({
  key,
  name,
  label,
  lat,
  lon,
  code: key === "chinaRoute" ? "CHN" : key === "brazilRoute" ? "BRA" : "USA",
}));
export const fmt = (v, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: d }) : "—";
export const signed = (v, d = 1) => (Number.isFinite(v) ? (v > 0 ? "+" : "") + fmt(v, d) : "—");
export const pct = (a, b) =>
  Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? (100 * (a - b)) / Math.abs(b) : null;
export const stamp = (day) => (day?.length === 7 ? day + "-01" : day?.slice(0, 10));
const dayMs = 86400000;
const sum = (arr, col) => arr.reduce((n, row) => n + row[col], 0);

export function inspectionWindows(rows = []) {
  const result = [];
  for (let i = 7; i < rows.length; i++) {
    const period = rows.slice(i - 7, i + 1);
    if (period.some((p, j) => j > 0 && Date.parse(p[0]) - Date.parse(period[j - 1][0]) !== 7 * dayMs))
      continue;
    const value = (group) => {
      const total = sum(group, 1),
        china = sum(group, 2);
      return { total, china, rest: total - china, day: group.at(-1)[0] };
    };
    const prev = value(period.slice(0, 4)),
      now = value(period.slice(4));
    const gap = now.total - prev.total;
    result.push({ now, prev, contribution: gap ? ((now.china - prev.china) * 100) / gap : null });
  }
  return result;
}

// Take the nearest observation in each previous year within half a week.
// Work in calendar dates rather than fixed offsets across leap years.
export function seasonal(series = [], years = 10) {
  const last = series.at(-1);
  if (!last) return null;
  const [day, value] = last;
  const prior = [];
  for (let i = 1; i <= years; i++) {
    const target = Date.parse(Number(day.slice(0, 4)) - i + stamp(day).slice(4));
    let best,
      dist = 4 * dayMs;
    for (const row of series) {
      const diff = Math.abs(Date.parse(stamp(row[0])) - target);
      if (diff < dist) {
        best = row;
        dist = diff;
      }
    }
    if (best) prior.push(best);
  }
  if (prior.length < 3) return null;
  const values = prior.map((r) => r[1]).sort((a, b) => a - b),
    n = values.length;
  const median = (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2;
  return { day, value, prior, median, low: values[0], high: values.at(-1), difference: pct(value, median) };
}

const topicsByPlace = [
  ["China", "CHN"],
  ["Brazil", "BRA"],
  ["India", "IND"],
  ["Chile", "CHL"],
  ["Panama", "PAN"],
  ["Ukraine", "UKR"],
  ["Russia", "RUS"],
  ["Argentina", "ARG"],
  ["Canada", "CAN"],
  ["Norway", "NOR"],
  ["Indonesia", "IDN"],
  ["Australia", "AUS"],
  ["Taiwan", "TWN"],
  ["Iran", "IRN"],
  ["Egypt", "EGY"],
  ["Vietnam", "VNM"],
  ["Japan", "JPN"],
  ["Mexico", "MEX"],
  ["Nigeria", "NGA"],
  ["Germany", "DEU"],
  ["United States", "USA"],
  ["USDA", "USA"],
  ["Texas", "USA"],
  ["Gulf Coast", "USA"],
  ["Illinois", "USA"],
  ["Iowa", "USA"],
  ["U.S.", "USA"],
  ["US", "USA"],
];
export function newsCountry(title) {
  return topicsByPlace.find(
    ([word, code]) =>
      areas[code] && (" " + title.replace(/[,:;’'“”]/g, " ") + " ").includes(" " + word + " "),
  )?.[1];
}
function fingerprint(text) {
  let value = 0;
  for (const ch of text) value = (Math.imul(value, 31) + ch.charCodeAt(0)) | 0;
  return (value >>> 0).toString(36);
}
export function clusterNews(input) {
  const groups = [];
  for (const r of [...input].sort((a, b) => b.at.localeCompare(a.at))) {
    if (!/^https:\/\//.test(r.url)) continue;
    const words = new Set(
      (r.title.toLowerCase().match(/[a-z0-9]+/g) || []).filter(
        (w) =>
          w.length > 2 &&
          ![
            "the",
            "and",
            "its",
            "for",
            "with",
            "from",
            "after",
            "are",
            "new",
            "over",
            "why",
            "says",
            "this",
            "that",
            "now",
            "how",
          ].includes(w),
      ),
    );
    const place = newsCountry(r.title);
    const match = groups.find((g) => {
      if (
        Math.abs(Date.parse(r.at) - Date.parse(g.at)) > 3 * dayMs ||
        !g.tags.some((k) => r.tags.includes(k)) ||
        (g.code && place && g.code !== place)
      )
        return false;
      const overlap = [...words].filter((w) => g.words.has(w)).length;
      // Multiple publishers can describe one event in different words.
      const commonLead =
        r.title.split(" ")[0].toLowerCase() === g.title.split(" ")[0].toLowerCase() &&
        [...words][0]?.length > 4;
      return (
        g.title === r.title ||
        (overlap >= 4 &&
          (overlap / Math.max(words.size, g.words.size) >= 0.62 ||
            (commonLead && overlap / Math.min(words.size, g.words.size) >= 0.4)))
      );
    });
    if (match) {
      if (!match.items.some((x) => x.url === r.url || x.publisher === r.publisher)) match.items.push(r);
    } else groups.push({ ...r, words, items: [r], key: "news-" + fingerprint(r.url), code: place });
  }
  return groups;
}
const freightInfo = {
  barge: ["St. Louis barge rate", "$/ton", 38.63, -90.18],
  lock: ["Lock 27 · soybeans", "t", 38.7, -90.18],
  riverSoy: ["River soybean volume", "t", 37.2, -89.5],
  riverWheat: ["River wheat volume", "t", 37.2, -89.5],
  truck: ["Truck freight", "Index", 41, -93],
  rail: ["Rail freight", "Index", 40, -96],
  ocean: ["Gulf ocean freight", "Index", 29, -90],
  pacific: ["Pacific ocean freight", "Index", 46, -124],
};
export function signalCatalog(d) {
  const out = {};
  function add(key, name, id, group, source, unit, series, lat, lon, code, details = {}) {
    if (!series?.length) return;
    const [day, value] = series.at(-1);
    const base = series.at(-2)?.[1];
    const compare = details.compare ?? base;
    const previousDay = details.window?.prev.day || series.at(-2)?.[0];
    const span = (Date.parse(stamp(day)) - Date.parse(stamp(previousDay))) / dayMs;
    const comparable =
      details.period === "month"
        ? span >= 28 && span <= 31
        : span === (details.period === "day" ? 1 : details.period === "4 weeks" ? 28 : 7);
    const change = comparable ? pct(value, compare) : null;
    const season = series.length >= 120 ? seasonal(series) : null;
    out[key] = {
      key,
      name,
      id,
      group,
      source,
      unit,
      series,
      lat,
      lon,
      code,
      day,
      value,
      compare,
      previousDay,
      change,
      season,
      label: fmt(value, unit === "t" ? 0 : 2) + (unit === "%" ? "" : " ") + unit,
      ...details,
    };
  }
  for (const [key, [name, unit, lat, lon]] of Object.entries(freightInfo))
    add(
      key,
      name,
      key === "riverWheat" ? "wheat" : "soybeans",
      "Freight",
      "freight",
      unit,
      d.freight?.[key],
      lat,
      lon,
      "USA",
      { next: "journey" },
    );
  add(
    "spread",
    "Gulf premium over Iowa",
    "soybeans",
    "Cash bids",
    "corridor",
    "$/bu",
    d.corridor?.Iowa,
    29.86,
    -90,
    "USA",
    { next: "journey" },
  );
  for (const id of ["soybeans", "wheat"]) {
    const windows = inspectionWindows(d.inspections?.[id]);
    const w = windows.at(-1);
    if (!w) continue;
    for (const [type, field] of [
      ["chinaFlow", "china"],
      ["soyFlow", "total"],
      ["wheatFlow", "total"],
    ]) {
      if ((id === "wheat") !== (type === "wheatFlow")) continue;
      const route = field === "china";
      add(
        type,
        route ? "US soybeans for China" : "US " + (id === "wheat" ? "wheat" : "soybean") + " inspections",
        id,
        "Inspections",
        "inspections",
        "t",
        windows.map((r) => [r.now.day, r.now[field]]),
        38.5,
        -97.5,
        "USA",
        {
          compare: w.prev[field],
          period: "4 weeks",
          windows,
          window: w,
          field,
          destination: route ? "CHN" : null,
          next: id === "soybeans" ? "journey" : null,
        },
      );
    }
  }
  add(
    "brazil",
    "Brazilian soybeans to China",
    "soybeans",
    "Exports",
    "brazil",
    "t",
    d.brazil,
    -14.2,
    -51.9,
    "BRA",
    { destination: "CHN", period: "month", next: "journey" },
  );
  add(
    "book",
    "US sales to China",
    "soybeans",
    "Sales",
    "sales",
    "t",
    d.sales?.soybeansChina?.map((r) => [r.day, r.net]),
    35,
    105,
    "CHN",
    { next: "journey" },
  );
  add(
    "mine",
    "Escondida output",
    "copper",
    "Copper",
    "mining",
    "t",
    d.mining?.find((x) => x.name === "Escondida")?.series,
    -24.27,
    -69.08,
    "CHL",
    { period: "month", next: "escondida" },
  );
  const pipe = d.pipes?.find((x) => x.name === "Tarvisio");
  if (pipe)
    add(
      "pipeline",
      "Tarvisio gas entry",
      "gas",
      "Pipelines",
      "pipes",
      "GWh/d",
      pipe.series,
      pipe.lat,
      pipe.lon,
      pipe.code,
      { period: "day" },
    );
  for (const id of ["oil", "gas"])
    add(
      id + "Stocks",
      id === "gas" ? "US gas in storage" : "US crude stocks",
      id,
      "Storage",
      "storage",
      id === "gas" ? "Bcf" : "kbbl",
      d.storage?.[id]?.series,
      38,
      -98,
      "USA",
    );
  for (const [k, [name, lat, lon]] of Object.entries(pads))
    add(
      "refinery-" + k,
      name + " utilization",
      "oil",
      "Refining",
      "refining",
      "%",
      d.refining?.[k],
      lat,
      lon,
      "USA",
    );
  for (const [k, [name, lat, lon]] of Object.entries(grids))
    add("load-" + k, k + " power demand", "gas", "Power", "grid", "MW", d.grid?.[k], lat, lon, "USA", {
      area: k,
      region: name,
      period: "day",
      next: "powerMap",
    });
  const byWeek = (values, end) =>
    values.map((value, i) => [
      new Date(Date.parse(end) - 7 * dayMs * (values.length - i - 1)).toISOString().slice(0, 10),
      value,
    ]);
  for (const p of d.ports || []) {
    if (p.weekly.length < 8 || !p.goods.length) continue;
    add(
      p.key,
      p.name + " exports",
      p.goods[0],
      "Ports",
      "ports",
      "t",
      byWeek(p.weekly, p.end),
      p.lat,
      p.lon,
      p.code,
      { goods: p.goods },
    );
  }
  for (const p of d.maritime || []) {
    add(
      p.key,
      p.name + " traffic",
      "oil",
      "Shipping",
      "maritime",
      "transits",
      byWeek(p.total, p.end),
      p.lat,
      p.lon,
      null,
      { traffic: "total" },
    );
  }
  for (const p of d.pipes || []) {
    if (p.name === "Tarvisio") continue;
    add(
      "flow-" + p.key,
      p.name + " gas entry",
      "gas",
      "Pipelines",
      "pipes",
      "GWh/d",
      p.series,
      p.lat,
      p.lon,
      p.code,
      { period: "day", site: p.key },
    );
  }
  const troll = d.fields?.find((r) => r.name === "Troll");
  if (troll)
    add(
      "trollGas",
      "Troll gas output",
      "gas",
      "Fields",
      "fields",
      "bn Sm³",
      troll.series.map(([day, , value]) => [day, value]),
      troll.lat,
      troll.lon,
      "NOR",
      { period: "month", next: "troll", site: "Troll" },
    );
  for (const p of d.mining || []) {
    if (p.name !== "Escondida")
      add(
        "mine-" + p.name.replaceAll(" ", "-"),
        p.name + " output",
        "copper",
        "Copper",
        "mining",
        "t",
        p.series,
        p.lat,
        p.lon,
        "CHL",
        { period: "month", site: p.name },
      );
  }
  return out;
}
export function rankSignals(catalog, today) {
  const candidates = Object.values(catalog)
    .flatMap((r) => {
      if (!Number.isFinite(r.change) || (!r.value && !r.compare)) return [];
      const age = (Date.parse(today) - Date.parse(stamp(r.day))) / dayMs;
      const life = r.period === "month" ? 98 : r.period === "day" ? 7 : 24;
      if (age > life || age < -1) return [];
      const horizon = r.period === "4 weeks" ? 4 : 1;
      const recent = r.series.slice(-60, -1);
      const past = recent.slice(horizon).map(([, v], i) => Math.abs(pct(v, recent[i][1]) ?? 0));
      const rarity =
        past.length >= 8 ? past.filter((x) => x < Math.abs(r.change)).length / past.length : 0.25;
      const magnitude = Math.min(1, Math.abs(r.change) / 45);
      const unusual = Math.min(1, Math.abs(r.season?.difference ?? 0) / 55);
      const raw =
        0.32 * rarity +
        0.27 * magnitude +
        0.21 * unusual +
        0.15 * (1 - Math.max(0, age) / life) +
        0.05 * Number(!!r.window || !!r.next);
      // Suppress percentages amplified by tiny starting volumes.
      const scale =
        r.season?.median ?? recent.map((r) => r[1]).sort((a, b) => a - b)[Math.floor(recent.length / 2)];
      const score =
        raw * (scale > 0 && r.compare >= 0 ? 0.5 + 0.5 * Math.min(1, r.compare / (0.25 * scale)) : 1);
      return [{ ...r, score, rarity: past.length >= 8 ? Math.round(rarity * 100) : null }];
    })
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const selected = [];
  for (const r of candidates) {
    if (selected.some((p) => p.group === r.group) || selected.filter((p) => p.id === r.id).length >= 2)
      continue;
    selected.push(r);
    if (selected.length === 5) break;
  }
  return selected;
}

export function atObservation(signal, day) {
  const i = signal.series.findIndex(([date]) => date === day);
  if (i < 0 || i === signal.series.length - 1) return signal;
  const series = signal.series.slice(0, i + 1);
  const value = series.at(-1)[1];
  const window = signal.windows?.[i];
  const compare = window ? window.prev[signal.field] : series.at(-2)?.[1];
  const previousDay = window?.prev.day || series.at(-2)?.[0];
  const span = (Date.parse(stamp(day)) - Date.parse(stamp(previousDay))) / dayMs;
  const valid =
    signal.period === "month"
      ? span >= 28 && span <= 31
      : span === (signal.period === "day" ? 1 : window ? 28 : 7);
  return {
    ...signal,
    day,
    series,
    window,
    value,
    previousDay,
    label: fmt(value, signal.unit === "t" ? 0 : 2) + (signal.unit === "%" ? "" : " ") + signal.unit,
    compare: valid ? compare : null,
    change: valid ? pct(value, compare) : null,
    season: seasonal(series),
  };
}

export function analogs(signal) {
  if (!signal || signal.change == null) return [];
  const n = signal.period === "4 weeks" ? 4 : 1;
  const limit = signal.period === "month" ? 45 : signal.period === "day" ? 2 : 8 * n;
  const candidates = [];
  for (let i = n; i < signal.series.length - n; i++) {
    const [day, v] = signal.series[i],
      prev = signal.series[i - n];
    const move = pct(v, prev[1]);
    const days = (Date.parse(stamp(day)) - Date.parse(stamp(prev[0]))) / dayMs;
    if (days <= 0 || days > limit || move == null || Math.sign(move) !== Math.sign(signal.change)) continue;
    candidates.push({ day, move });
  }
  return candidates.sort((a, b) => Math.abs(a.move - signal.change) - Math.abs(b.move - signal.change));
}
export const rootTitles = {
  journey: "Soybeans · field to port",
  powerMap: "US power plants",
  refineries: "US refineries",
  wire: "News",
  rules: "Trade policy",
  stake: "Institutional holdings",
  curves: "Futures curves",
  companies: "Companies",
  economy: "Macro & volatility",
  chain: "Physical markets",
  etfs: "Funds",
};
export function titleOf(key, model) {
  if (!key) return "";
  const { catalog, plants, news } = model;
  return Object.hasOwn(themes, key)
    ? themes[key][0]
    : Object.hasOwn(instruments, key)
      ? instruments[key][0]
      : Object.hasOwn(macro, key)
        ? macro[key][0]
        : Object.hasOwn(assets, key)
          ? assets[key].name
          : Object.hasOwn(history, key)
            ? history[key].name
            : Object.hasOwn(rootTitles, key)
              ? rootTitles[key]
              : catalog[key]?.name || plants[key]?.name || news.find((n) => n.key === key)?.title || "";
}
export function relatedId(key, model, fallback) {
  if (Object.hasOwn(themes, key)) return themes[key][1];
  if (Object.hasOwn(instruments, key)) return instruments[key][1] || fallback;
  if (key === "journey") return "soybeans";
  if (["powerMap", "OVX", "refineries", "stake"].includes(key)) return key === "powerMap" ? "gas" : "oil";
  if (key === "CUSR0000SAF11") return "wheat";
  return (
    model.catalog[key]?.id ||
    assets[key]?.id ||
    history[key]?.id ||
    model.plants[key]?.id ||
    model.news.find((x) => x.key === key)?.tags.find((k) => Object.hasOwn(markets, k)) ||
    fallback
  );
}
export function buildDesk(d, today) {
  const catalog = signalCatalog(d);
  const plants = Object.fromEntries(
    (d.generation?.plants || []).map((p) => [
      "plant-" + p.id,
      { ...p, key: "plant-" + p.id, code: "USA", id: "gas", label: fmt(p.mw) + " MW" },
    ]),
  );
  const news = clusterNews(
    [...(d.headlines || []), ...(d.gdelt || [])].filter((r) => {
      const age = (Date.parse(today) - Date.parse(r.at.slice(0, 10))) / dayMs;
      return age >= 0 && age <= 7;
    }),
  );
  return { catalog, plants, news, brief: rankSignals(catalog, today), today };
}

export function deskView(view, params, model) {
  const desk = params.get("desk");
  if (
    !Object.hasOwn(desks, desk) ||
    desk === "world" ||
    view.event ||
    view.lens ||
    view.code ||
    view.panel !== "overview"
  )
    return view;
  const key = params.get("focus") || "";
  const focus = /^[\w-]{1,70}$/.test(key) && !Object.hasOwn(Object.prototype, key) ? key : "";
  const panelTitle = titleOf(focus, model) || desks[desk];
  const { catalog, plants, brief, news } = model;
  const getNode = (k) => {
    const item = catalog[k] || assets[k] || history[k] || plants[k];
    if (!item) return null;
    const observed = k === focus && catalog[k] ? atObservation(item, params.get("inspect")) : item;
    return { ...observed, key: k };
  };
  const info = news.find((n) => n.key === focus);
  let nodes = [],
    hint = "Selected locations";
  if (focus === "journey") {
    nodes = journey;
    hint = "Schematic route";
  } else if (focus === "powerMap") {
    nodes = Object.values(plants);
    hint = "Nameplate MW";
  } else if (focus === "refineries") {
    nodes = Object.values(catalog).filter((r) => r.group === "Refining");
    hint = "Districts";
  } else if (focus === "chain") {
    nodes = Object.values(catalog).filter((r) => r.group !== "Power" && r.group !== "Refining");
    hint = "Supply chain";
  } else if (focus && getNode(focus)) {
    nodes = [getNode(focus)];
    hint = nodes[0].destination ? "Schematic link" : nodes[0].group || nodes[0].label;
  } else if (Object.hasOwn(themes, focus)) {
    nodes = themes[focus][4].map(getNode).filter(Boolean);
  } else if (Object.hasOwn(instruments, focus)) {
    nodes = Object.keys(assets)
      .filter((k) => assets[k].companies[focus])
      .map(getNode);
  } else if (info?.code) {
    const [lon, lat] = areas[info.code].center;
    nodes = [{ key: info.key, code: info.code, lat, lon, name: areas[info.code].name, label: "In headline" }];
    hint = "Country mention";
  } else if (!focus && desk === "briefing") {
    nodes = brief;
    hint = "Top developments";
  } else if (!focus && desk === "explore") {
    nodes = Object.keys(assets).map(getNode);
    hint = "Featured sites";
  }
  if (focus === "powerMap" && view.q) {
    const q = view.q.toLowerCase();
    nodes = nodes.filter((r) => [r.name, r.area, r.state, r.operator].join(" ").toLowerCase().includes(q));
  }
  const node = nodes.find((n) => n.key === params.get("point")) || (nodes.length === 1 ? nodes[0] : null);
  const base = {
    ...view,
    desk,
    model,
    focus,
    panelTitle,
    sub: params.get("sub") || "",
    point: params.get("point"),
  };
  if (!nodes.length && focus !== "powerMap") return base;
  const selection =
    node?.destination ||
    (focus === "journey" && ["chinaRoute", "brazilRoute"].includes(node?.key) ? "CHN" : null);
  const route = selection && focus === "journey" ? journey[node.key === "chinaRoute" ? 4 : 6] : node;
  return {
    ...base,
    lens: "desk",
    nodes,
    node: selection ? { ...route, label: node.label } : node,
    destination: selection,
    extra: { nodes, title: panelTitle, hint, source: node?.source ? sources[node.source]?.[0] : "Markets" },
  };
}

// Center both endpoints on a sphere, including links across the date line.
// Increase altitude on the longest links so neither point sits beyond the limb.
export function routeHome(start, end) {
  const rad = Math.PI / 180;
  const vector = ([lon, lat]) => [
    Math.cos(lat * rad) * Math.cos(lon * rad),
    Math.cos(lat * rad) * Math.sin(lon * rad),
    Math.sin(lat * rad),
  ];
  const a = vector(start),
    b = vector(end),
    [x, y, z] = a.map((v, i) => v + b[i]);
  const cosHalf = Math.hypot(x, y, z) / 2;
  return {
    lon: Math.atan2(y, x) / rad,
    lat: Math.atan2(z, Math.hypot(x, y)) / rad,
    height: Math.max(1.9e7, Math.min(3.6e7, 6.4e6 * (1.08 / Math.max(0.001, cosHalf) - 1))),
  };
}
