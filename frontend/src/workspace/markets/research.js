import { additional, catalog, chains, isAdditional, profilePatch } from "./coverage.js";
import { markets, areas, events, priceOn } from "./model.js";
import { instruments, macro, assets, history, themes, titleOf, relatedId, pct } from "./deskModel.js";
import { lensPatch } from "./intelligence.js";

// Venue-qualified allowlist. A shared ticker never implies a shared benchmark.
const contracts = {
  BRENTOIL: ["Brent", "$/bbl", "oil"],
  CL: ["WTI", "$/bbl", "oil"],
  NATGAS: ["Henry Hub", "$/MMBtu", "gas"],
  COPPER: ["Copper", "$/lb", "copper"],
  HO: ["NY Harbor diesel", "$/gal", "oil"],
  GOLD: ["Gold", "$/oz"],
  SILVER: ["Silver", "$/oz"],
  PLATINUM: ["Platinum", "$/oz"],
  PALLADIUM: ["Palladium", "$/oz"],
  JP225: ["Japan 225", "points"],
  KR200: ["Korea 200", "points"],
  SP500: ["S&P 500", "points"],
  XYZ100: ["XYZ 100", "points"],
  EUR: ["EUR/USD", "USD"],
  GBP: ["GBP/USD", "USD"],
  JPY: ["USD/JPY", "JPY"],
  ...Object.fromEntries(
    "NVDA TSM INTC MSFT CVX SMH XLE AMD AVGO ASML TSLA GOOGL MU ORCL META AMZN RIVN QCOM AMAT GEV LRCX URNM"
      .split(" ")
      .map((k) => [k, [catalog[k]?.name || k, "USD", instruments[k]?.[1]]]),
  ),
};
export const perps = Object.fromEntries([
  ...Object.entries(contracts).map(([k, v]) => ["xyz:" + k, v]),
  ...["2Y", "10Y", "30Y"].map((k) => ["para:" + k, [k + " Treasury yield", "%"]]),
]);
export const matching = (key) =>
  ({
    wti: "xyz:CL",
    diesel: "xyz:HO",
    gold: "xyz:GOLD",
    silver: "xyz:SILVER",
    platinum: "xyz:PLATINUM",
    palladium: "xyz:PALLADIUM",
    oil: "xyz:BRENTOIL",
    gas: "xyz:NATGAS",
    copper: "xyz:COPPER",
  })[key] || (perps["xyz:" + key] ? "xyz:" + key : null);

export function status(board, coin, now) {
  const row = board?.quotes?.[coin];
  const fresh = (t, ms) => Number.isFinite(t) && now - t >= -5000 && now - t < ms;
  if (!row || !fresh(board.asOf, 15000) || !fresh(board.verified, 360000) || !fresh(row.contextAt, 15000))
    return "Feed paused";
  if (!fresh(row.tradeAt, 120000) || !(row.price > 0)) return "Last trade stale";
  if (!fresh(row.bookAt, 60000) || !(row.ask >= row.bid && row.bid > 0 && row.askSize > 0 && row.bidSize > 0))
    return "Quote stale";
  if ((row.ask - row.bid) / row.bid > 0.003 || Math.abs(row.price / row.bid - 1) > 0.01) return "Thin market";
  if (row.month && !/^\d{4}-\d{2}$/.test(row.month)) return row.month;
  return "";
}

// A contract may share a geographic parent without sharing its price series.
export function contractRoute(coin, mode = "perp", weekend = null) {
  if (!Object.hasOwn(perps, coin)) return {};
  const ticker = coin.split(":")[1];
  const company = Object.hasOwn(instruments, ticker);
  return {
    ...lensPatch(null),
    ...(perps[coin][2] ? { commodity: perps[coin][2] } : {}),
    desk: company ? "markets" : null,
    focus: company ? ticker : null,
    space: "research",
    studyMode: mode,
    contract: coin,
    weekend,
    range: null,
    group: null,
  };
}

export function observationPrices(points, r) {
  if (!r?.previousDay || r.change == null) return [];
  const end = (day) =>
    day.length === 7
      ? new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5)), 0)).toISOString().slice(0, 10)
      : day;
  const a = priceOn(points, end(r.previousDay)),
    b = priceOn(points, end(r.day));
  return a && b && a[0] < b[0] ? [a, b] : [];
}

export function searchMarkets(entries, query) {
  const term = query.trim().toLowerCase();
  const tokens = term.split(/\s+/);
  const ranked = [];
  for (const row of entries) {
    const label = row.label.toLowerCase(),
      kind = row.kind.toLowerCase();
    const type = kind.split(" · ")[0];
    const text = type === "country" ? label + " " + row.alias : row.match;
    if (!tokens.every((t) => text.includes(t))) continue;
    if (term.length === 2 && !text.split(/[^a-z0-9]+/).some((word) => word.startsWith(term))) continue;
    const rank = !term
      ? Number(type === "theme")
      : label === term || (type !== "country" && kind.endsWith("· " + term))
        ? 7
        : row.alias.split(" ").includes(term)
          ? 6
          : label.startsWith(term)
            ? 5
            : row.alias.includes(term)
              ? 4
              : type === "future"
                ? 3
                : label.includes(term)
                  ? 2
                  : 1;
    ranked.push({ ...row, rank });
  }
  const sorted = ranked.sort((a, b) => b.rank - a.rank);
  if (!term) return sorted.slice(0, 60);
  const buckets = new Map();
  for (const hit of sorted) {
    const kind = hit.kind.split(" · ")[0];
    const group = ["Country", "Site", "Power plant"].includes(kind)
      ? "Places"
      : kind === "News"
        ? "Reporting"
        : ["Indicator", "Theme", "Study", "Event"].includes(kind)
          ? "Activity"
          : "Instruments";
    if (!buckets.has(group)) buckets.set(group, []);
    buckets.get(group).push(hit);
  }
  const lists = [...buckets.values()];
  return [...lists.flatMap((g) => g.slice(0, 4)), ...lists.flatMap((g) => g.slice(4))].slice(0, 60);
}

export function route(key, view) {
  if (isAdditional(key)) return profilePatch(key);
  const unscoped = view.home || (view.space === "research" && !view.params?.has("commodity"));
  const commodity = relatedId(key, view.model, unscoped ? null : view.id);
  return {
    ...lensPatch(null),
    commodity,
    range: null,
    group: null,
    desk: "markets",
    focus: key,
    space: "research",
    contract: null,
    studyMode: null,
  };
}

export function indexEntries(view, privateTools = true) {
  const all = [];
  const add = (label, kind, patch, alias = "") =>
    all.push({
      label,
      kind,
      patch,
      alias: alias.toLowerCase(),
      match: (label + " " + kind + " " + alias).toLowerCase(),
    });
  const aliases = { gas: "ng natgas", oil: "brent bz", copper: "hg", soybeans: "zs", wheat: "zw" };
  const topic = (id) => [markets[id]?.[0], aliases[id]].filter(Boolean).join(" ");
  for (const [id, [name, ref]] of Object.entries(markets))
    add(
      name,
      "Commodity · " + ref,
      { ...lensPatch(null), commodity: id, space: view.space === "research" ? "research" : null },
      id + " " + (aliases[id] || ""),
    );
  for (const a of additional)
    add(
      a.name,
      (a.group === "companies"
        ? "Company"
        : a.group === "funds"
          ? "Fund"
          : a.group === "macro"
            ? "Macro"
            : "Commodity") +
        " · " +
        (a.symbol || (a.group === "commodities" ? a.label : a.key)),
      profilePatch(a.key),
      a.key + " " + (a.symbol || "") + " " + a.label,
    );
  for (const path of chains)
    add(
      path.name,
      "Supply chain",
      { ...profilePatch(path.root, "exposure"), path: path.root },
      path.stages.flatMap((s) => s.keys).join(" "),
    );
  for (const [code, a] of Object.entries(areas))
    add(a.name, "Country · " + markets[view.id][0], { ...lensPatch(null, code), space: null }, code);
  for (const e of events)
    add(
      e.title,
      "Event · " + e.place,
      {
        ...lensPatch(null),
        event: e.id,
        commodity: e.goods.includes(view.id) ? view.id : e.goods[0],
        date: e.day,
        space: null,
      },
      e.goods.join(" "),
    );
  if (privateTools)
    for (const [key, [name, unit, id]] of Object.entries(perps))
      add(
        name,
        "Perp · " + key,
        contractRoute(key),
        [
          unit,
          key.split(":")[1],
          id && matching(id) === key && markets[id][0],
          key === "xyz:NATGAS" ? "ng" : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
  for (const [group, list] of [
    ["Security", instruments],
    ["Macro", macro],
    ["Site", assets],
    ["Theme", themes],
    ["Study", history],
    ["Indicator", view.model.catalog],
    ["Power plant", view.model.plants],
  ]) {
    for (const [key, item] of Object.entries(list)) {
      const kind = group === "Security" && item[2] ? "Fund" : group;
      add(
        titleOf(key, view.model),
        kind + " · " + (group === "Security" ? key : item.group || item.label || item.area || key),
        route(key, view),
        key + " " + (item.operator || "") + (group === "Indicator" ? " " + topic(item.id) : ""),
      );
    }
  }
  for (const [id, row] of Object.entries(view.records.strips || {}))
    for (const [month, symbol] of row.curve)
      add(
        symbol,
        "Future · " + deliveryMonth(month) + " · " + markets[id][1] + " · " + (symbol.split(".")[1] || ""),
        {
          ...route("curves", view),
          commodity: id,
          maturity: month,
          studyMode: "curve",
        },
        markets[id][0] + " " + markets[id][1] + " " + symbol.slice(0, 2),
      );
  for (const story of view.model.news)
    add(
      story.title,
      "News · " + story.publisher,
      { ...route(story.key, view), desk: "briefing" },
      story.tags.map(topic).join(" "),
    );
  return all;
}

export const hour = 3600000;
export function compareRows(primary, secondary) {
  const byDate = new Map(secondary);
  const rows = primary.filter(([day, v]) => Number.isFinite(v) && Number.isFinite(byDate.get(day)));
  const start = rows[0];
  if (!start || !start[1] || !byDate.get(start[0])) return [];
  return rows.map(([t, x]) => [
    t,
    pct(x, start[1]),
    pct(byDate.get(t), byDate.get(start[0])),
    x,
    byDate.get(t),
  ]);
}
export function calendar(records, today) {
  return Object.entries(records.calendar || {})
    .flatMap(([name, days]) =>
      days
        .filter((day) => day >= today)
        .slice(0, 1)
        .map((day) => ({ name, day })),
    )
    .sort((a, b) => a.day.localeCompare(b.day));
}
export function seriesFor(key, records) {
  return records.securities?.[key] || records.macro?.[key] || records.volatility?.[key];
}
export function replayStats(w) {
  const first = w.bars[0],
    last = w.bars.at(-1);
  return {
    perp: last[0] + hour === w.end ? pct(last[1], first[1]) : null,
    future: w.reopen ? pct(w.reopen, w.close) : null,
  };
}
export const observationTitle = (r) => (r.key === "chinaFlow" ? "US soybean inspections for China" : r.name);
export const descriptionOf = (r) =>
  r.source === "ports"
    ? "Port traffic · all cargo"
    : r.group === "Power"
      ? "Grid demand · gas context"
      : r.group;
export const deliveryMonth = (month) =>
  /^\d{4}-\d\d$/.test(month)
    ? new Date(month + "-01T00:00Z").toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : month;
export const crossMarketFunds = ["SPY", "QQQ", "DBA", "COPX", "XLE"];

// Align every line to the same trading dates before rebasing. Never fill missing prices.
export function fundReturns(securities, count) {
  const funds = crossMarketFunds
    .map((key) => ({
      key,
      prices: new Map((securities?.[key] ?? []).filter(([, v]) => Number.isFinite(v) && v > 0)),
    }))
    .filter((fund) => fund.prices.size > 1);
  const dates = funds.length
    ? Array.from(funds[0].prices.keys())
        .filter((day) => funds.every((fund) => fund.prices.has(day)))
        .sort()
        .slice(-count)
    : [];
  return {
    dates,
    lines: funds.map(({ key, prices }) => ({
      key,
      moves: dates.map((day) => pct(prices.get(day), prices.get(dates[0]))),
    })),
  };
}

// A bare Research URL has no subject. A named commodity URL still opens its price chart.
export function isResearchHome(params) {
  if (params.get("space") !== "research") return false;
  const mode = params.get("studyMode");
  if (mode) return mode === "home";
  return !["commodity", "focus", "event", "country", "desk", "contract", "lens"].some((key) =>
    params.get(key),
  );
}

export const researchHome = {
  ...lensPatch(null),
  space: "research",
  studyMode: "home",
  range: null,
  scope: null,
};

export function tableGroup(view) {
  if (view.home) return view.params.get("group") || "commodities";
  const { params, focus, model } = view;
  return (
    params.get("group") ||
    (isAdditional(focus) && catalog[focus].group) ||
    (params.get("contract")
      ? "perps"
      : model.catalog[focus]
        ? "physical"
        : macro[focus]
          ? "macro"
          : instruments[focus]?.[2]
            ? "funds"
            : instruments[focus]
              ? "companies"
              : view.records.strips?.[view.id]
                ? "curves"
                : "companies")
  );
}
export function dailyMove(bars, now) {
  const end = bars?.at(-1);
  if (!end || !(end[0] + hour <= now && now - end[0] < 2 * hour)) return null;
  const base = bars.find((b) => b[0] === end[0] - 24 * hour);
  return base ? pct(end[1], base[1]) : null;
}
export function storyWindow(points, story) {
  const day = story.at.slice(0, 10);
  const distance = (d) => (Date.parse(d) - Date.parse(day)) / 86400000;
  const rows = points.filter(([d]) => Math.abs(distance(d)) <= 14);
  const before = rows.findLast(([d]) => distance(d) < 0 && distance(d) >= -7);
  const after = rows.find(([d]) => distance(d) > 0 && distance(d) <= 7);
  return { rows, before, after, day };
}

export const monitorStore = "nisar.markets.monitors.v1";
export function savedMonitors() {
  try {
    const items = JSON.parse(localStorage.getItem(monitorStore));
    if (Array.isArray(items))
      return items.filter(
        (r) =>
          typeof r?.search === "string" &&
          typeof r.name === "string" &&
          (!r.coin || Object.hasOwn(perps, r.coin)),
      );
  } catch {
    /* local-only storage may be disabled */
  }
  return [];
}

export function followedMarkets(watch, items = savedMonitors()) {
  const ids = new Set(watch.rows.map(({ item }) => item.id));
  for (const item of items) {
    const p = new URLSearchParams(item.search);
    const related = item.coin ? perps[item.coin]?.[2] : p.get("commodity");
    if (related) ids.add(related);
    const vs = instruments[p.get("vs")];
    if (vs) ids.add(vs[1]);
  }
  return ids;
}

export function priceWindow(points, range) {
  if (range === "All" || !points.length) return points;
  const from = Date.parse(points.at(-1)[0]) - 86400000 * (range === "1M" ? 30 : 365);
  return points.filter(([day]) => Date.parse(day) >= from);
}
