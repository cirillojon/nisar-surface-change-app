import registry from "./registry.json";
import { markets, sourceFor, series } from "./model.js";
import { instruments, macro, pct } from "./deskModel.js";
import { lensPatch } from "./intelligence.js";

export const catalog = Object.create(null);
for (const [key, [name, label, unit]] of Object.entries(markets))
  catalog[key] = { key, name, label, unit, group: "commodities", core: true, links: [key] };
for (const [key, name, label, unit, ref] of registry.commodities)
  catalog[key] = {
    key,
    name,
    label,
    unit,
    group: "commodities",
    symbol: /^[A-Z]+$/.test(ref) ? ref + "=F" : null,
    links: [key],
  };
for (const group of ["companies", "funds"]) {
  for (const [key, name, label, links, cik] of registry[group])
    catalog[key] = { key, name, label, group, cik, unit: "USD", links: links.split(" ").filter(Boolean) };
}
for (const [key, name, unit] of [
  ...registry.indicators,
  ...Object.entries(macro).map(([key, row]) => [key, ...row]),
])
  catalog[key] = {
    key,
    name,
    unit,
    group: "macro",
    label: ["VIX", "OVX", "GVZ"].includes(key) ? "Cboe" : "FRED",
    links: [],
  };

export const universe = Object.values(catalog);
export const additional = universe.filter((a) => !a.core && !instruments[a.key] && !macro[a.key]);
export const isAdditional = (key) => !!catalog[key] && !catalog[key].core && !instruments[key] && !macro[key];
export const groups = { commodities: "Commodities", companies: "Companies", funds: "Funds", macro: "Macro" };
export function profilePatch(key, sub = null) {
  const core = catalog[key]?.core;
  return {
    ...lensPatch(null),
    space: "research",
    studyMode: "profile",
    desk: core ? null : "markets",
    commodity: core ? key : null,
    focus: core ? null : key,
    range: null,
    sub,
    group: null,
    vs: null,
  };
}
export function currentProfile(view) {
  if (view.space !== "research" || view.params.get("studyMode") !== "profile") return null;
  return catalog[view.focus || view.params.get("commodity")] || null;
}

export function observations(key, d) {
  return (
    d.listings?.[key]?.rows ||
    d.benchmarks?.[key]?.rows ||
    d.indicators?.[key]?.rows ||
    d.securities?.[key] ||
    d.macro?.[key] ||
    d.volatility?.[key]
  );
}
export function quote(asset, d) {
  const rows = observations(asset.key, d);
  const q = asset.core && d.quotes?.[asset.key];
  const [day, value] = rows?.at(-1) || [q?.day, q?.price];
  const previous = rows?.at(-2)?.[1] ?? q?.previous;
  const move = ["%", "pp"].includes(asset.unit) ? null : pct(value, previous);
  return { day, value, move };
}
export function moreRows(group, d) {
  return additional
    .filter((a) => a.group === group)
    .map((a) => {
      const { day, value, move } = quote(a, d);
      const name = group === "commodities" ? a.name + " · " + a.label : a.key + " · " + a.name;
      const period =
        d.benchmarks?.[a.key]?.period ||
        (group === "macro" ? "Prior reading" : a.symbol ? "Futures · 1 session" : "1 session");
      return [name, day, value, a.unit, move, day ? period : "Unavailable", profilePatch(a.key)];
    });
}

// Industry pathways are directional research links. Specific company relationships
// require a cited facility or contract, separately listed in the evidence panel.
export const chains = [
  [
    "Corn & biofuels",
    "corn",
    ["Farm inputs", "NTR DE CTVA"],
    ["Crop", "corn"],
    ["Processors", "ADM VLO INGR"],
    ["Fuel", "ethanol gasoline"],
  ],
  [
    "Animal feed",
    "liveCattle",
    ["Feed", "meal corn"],
    ["Livestock", "feeders liveCattle hogs"],
    ["Processing", "TSN"],
    ["Food service", "MCD"],
  ],
  [
    "Oilseed crushing",
    "soybeans",
    ["Oilseeds", "soybeans canola"],
    ["Crushing", "BG ADM"],
    ["Products", "meal beanOil"],
    ["Alternatives", "palm"],
  ],
  [
    "Crop nutrients",
    "potash",
    ["Feedstocks", "gas phosphate potash"],
    ["Producers", "NTR CF MOS"],
    ["Products", "urea fertilizer"],
    ["Crops", "corn wheat rice"],
  ],
  [
    "Refining & fuels",
    "wti",
    ["Crude", "oil wti"],
    ["Refiners", "VLO MPC PSX"],
    ["Fuels", "diesel gasoline"],
    ["Freight", "FDX UPS UNP"],
  ],
  [
    "Gas exports",
    "lng",
    ["Gas", "gas"],
    ["Pipelines", "KMI WMB"],
    ["Exporters", "LNG SHEL"],
    ["Benchmarks", "lng europeGas"],
  ],
  [
    "Steel & construction",
    "iron",
    ["Mines", "BHP RIO VALE"],
    ["Raw materials", "iron coal zinc"],
    ["Steel", "NUE"],
    ["Machinery", "CAT DE"],
  ],
  [
    "Nuclear power",
    "uranium",
    ["Fuel", "uranium CCJ"],
    ["Equipment", "BWXT"],
    ["Generators", "CEG VST SO"],
    ["Demand", "MSFT AMZN"],
  ],
  [
    "Battery materials",
    "lithium",
    ["Materials", "lithium nickel cobalt graphite"],
    ["Producers", "ALB VALE"],
    ["Automakers", "TSLA RIVN GM"],
    ["Funds", "LIT REMX"],
  ],
  [
    "Precious metals",
    "gold",
    ["Miners", "B NEM AEM PAAS"],
    ["Metals", "gold silver"],
    ["Funds", "GLD SLV GDX SIL"],
  ],
  [
    "Vehicle components",
    "palladium",
    ["Inputs", "platinum palladium rubber aluminum"],
    ["Equipment", "APTV PCAR"],
    ["Automakers", "TM F GM"],
  ],
  [
    "Electronics",
    "tin",
    ["Materials", "tin copper rareEarths"],
    ["Tools", "ASML AMAT LRCX"],
    ["Fabrication", "TSM INTC MU"],
    ["Design", "NVDA AMD QCOM"],
  ],
  [
    "Grid expansion",
    "copper",
    ["Materials", "copper aluminum lead"],
    ["Equipment", "ETN GEV SIEGY"],
    ["Utilities", "AEP NEE DUK"],
    ["Data centers", "DLR EQIX"],
  ],
  [
    "Aerospace & defense",
    "aluminum",
    ["Metals", "aluminum nickel rareEarths"],
    ["Components", "RTX HON"],
    ["Systems", "LMT BA NOC GD"],
  ],
  [
    "Food & beverages",
    "cocoa",
    ["Crops", "sugar cocoa coffee wheat palm"],
    ["Brands", "HSY MDLZ NSRGY SBUX PEP"],
    ["Prices", "CUSR0000SAF11 CPIAUCSL"],
  ],
  [
    "Housing & timber",
    "lumber",
    ["Timber", "WY lumber"],
    ["Construction", "PAVE"],
    ["Activity", "PERMIT HOUST"],
    ["Rates", "DGS10 DGS30"],
  ],
  [
    "Freight costs",
    "diesel",
    ["Fuel", "diesel oil"],
    ["Rail", "UNP CSX CNI"],
    ["Ocean", "SBLK ZIM FRO STNG"],
    ["Goods", "cotton wheat coal"],
  ],
].map(([name, root, ...steps]) => ({
  name,
  root,
  stages: steps.map(([role, list]) => ({ role, keys: list.split(" ") })),
}));

export function pathsFor(a) {
  const score = (path) =>
    path.stages.some((s) => s.keys.includes(a.key))
      ? 2
      : path.stages.some((s) => s.keys.some((k) => a.links.includes(k)))
        ? 1
        : 0;
  return chains.filter(score).sort((x, y) => score(y) - score(x));
}

export function related(a) {
  return universe
    .filter((b) => b !== a && b.links.some((k) => a.links.includes(k)))
    .sort(
      (x, y) =>
        Number(y.label === a.label) - Number(x.label === a.label) ||
        y.links.filter((k) => a.links.includes(k)).length - x.links.filter((k) => a.links.includes(k)).length,
    );
}

const inputs = {
  meal: "soybeans",
  beanOil: "soybeans",
  lng: "gas",
  europeGas: "gas",
  wti: "oil",
  diesel: "oil",
  gasoline: "oil",
  ethanol: "corn",
  feeders: "liveCattle",
  fertilizer: "phosphate",
};
export const underlying = (key) => inputs[key] || key;
const physicalNames = {
  liveCattle: "Cattle meat",
  hogs: "Pig meat",
  urea: "Nitrogen · fixed ammonia",
  canola: "Rapeseed",
  rareEarths: "Rare earths",
  lumber: "Sawnwood",
  iron: "Crude iron ore",
  aluminum: "Smelted aluminum",
};
export function geography(key, d) {
  const data = d.origins?.[key] || d.crops?.[key] || d.energy?.[key] || d.minerals?.[key];
  const values = data?.values || series[key];
  const [label, link, year, unit] = sourceFor(key);
  const name = physicalNames[key] || markets[key]?.[3] || catalog[key].name;
  return {
    name,
    values,
    year: data?.year || year,
    unit: key === "lumber" ? "m³" : key === "coal" ? "TWh" : unit,
    source: data?.url ? "OWID" : label,
    url: data?.url || (key === "lumber" ? "https://www.fao.org/faostat/en/#data/FO" : link),
  };
}
export function originPatch(key, code) {
  return {
    ...lensPatch(null, code),
    space: null,
    commodity: markets[key] ? key : null,
    origin: markets[key] ? null : key,
    studyMode: null,
    range: null,
  };
}

export function observationPeriod(key, d) {
  return d.benchmarks?.[key]?.period || "Daily";
}

export function periodEnd(rows, period) {
  if (period !== "Monthly" && period !== "Annual") return rows;
  const size = period === "Monthly" ? 7 : 4;
  const suffix = size === 4 ? "-01-01" : "-01";
  const buckets = new Map();
  for (const [day, value] of rows) buckets.set(day.slice(0, size) + suffix, value);
  return Array.from(buckets);
}

export function periodDate(day, period) {
  if (period === "Annual") return day.slice(0, 4);
  if (period === "Monthly")
    return new Date(day + "T00:00Z").toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  return day;
}
