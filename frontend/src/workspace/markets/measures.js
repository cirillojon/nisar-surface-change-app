import { areas, regionalLayer } from "./model.js";

// Approximate regional anchors. None identifies a specific elevator or berth.
const districts = {
  "North Central": [41.4, -89.3],
  Southwest: [38.6, -89.7],
  "South Central": [38.9, -89.1],
  North: [42.17, -89.4],
  West: [40.5, -90.6],
  Wabash: [38.55, -87.68],
  "Little Egypt": [37.6, -89.1],
  Chicago: [41.87, -87.63],
  Central: [40.05, -88.96],
  "Mississippi River": [39.94, -91.38],
  "North Illinois River": [41.32, -89.1],
  "South Illinois River": [39.75, -90.6],
};
const regions = {
  Pacific: [46.1, -123.4],
  Gulf: [29.85, -90],
  Atlantic: [36.9, -76.3],
  Lakes: [46.75, -92.1],
  Interior: [39.1, -94.6],
};
const states = {
  AL: ["Alagoas", -9.6, -36.6],
  PE: ["Pernambuco", -8.34, -37.9],
  GO: ["Goiás", -15.96, -49.8],
  MG: ["Minas Gerais", -18.5, -44.5],
  MS: ["Mato Grosso do Sul", -20.5, -54.6],
  MT: ["Mato Grosso", -12.6, -55.8],
  PR: ["Paraná", -24.7, -51.5],
  SP: ["São Paulo", -22.3, -48.8],
};
const countryNames = new Map(Object.entries(areas).map(([code, c]) => [c.name.toLowerCase(), code]));
export function destinationCode(name) {
  return (
    {
      "Korea Rep": "KOR",
      "Un Kingdom": "GBR",
      "Korea South": "KOR",
      "Viet Nam": "VNM",
      "Dominican Rep": "DOM",
      "China Pr": "CHN",
    }[name] || countryNames.get(name.toLowerCase())
  );
}
const crops = { rice: "Rice", wheat: "Winter Wheat", cotton: "Cotton", soybeans: "Soybean" };
const sum = (a) => a.reduce((x, y) => x + y, 0);
const number = (n, digits = 1) => n.toLocaleString("en-US", { maximumFractionDigits: digits });
export const plus = (n, d = 1) => (n > 0 ? "+" : "") + number(n, d);
export const relative = (v, b) => (b ? plus(100 * (v / b - 1)) + "%" : "—");
const byValue = (a, b) => b.value - a.value;
const center = (code) => ({
  code,
  name: areas[code].name,
  lat: areas[code].center[1],
  lon: areas[code].center[0],
});
function seriesPoint(key, record, series, unit) {
  const [day, value] = series.at(-1);
  return { ...record, key, series, unit, day, value, label: number(value, 3) + " " + unit };
}
export function extraLenses(id) {
  const energy = ["gas", "oil"].includes(id);
  const grain = ["wheat", "soybeans"].includes(id);
  return {
    exposure: "Import exposure",
    ...(grain && { shipments: "Grain flows", cash: "Cash vs futures" }),
    ...(id === "oil" && { crude: "Crude exports" }),
    ...(energy && { storage: "US inventories", fields: "Oil & gas fields" }),
    ...(id === "gas" && { pipes: "Pipeline flows" }),
    ...(id === "copper" && { mining: "Copper mines" }),
    ...(id === "sugar" && { mills_now: "Mill output" }),
    ...(regionalLayer(id) && {
      hazards: "Hazard overlap",
      ...(id !== "oil" && { greenness: "Crop health" }),
    }),
    maritime: "Chokepoints",
    ...(["rice", "wheat", "sugar", "palm"].includes(id) && { retail: "Retail prices" }),
    ...(["wheat", "rice", "soybeans", "cotton"].includes(id) && { releases: "Report history" }),
  };
}

export function exposure(product, selected) {
  const exporters = Object.keys(product.buyers);
  const valid = exporters.filter((code) => selected?.includes(code));
  const origins = valid.length ? valid : exporters.slice(0, 2);
  const buyers = new Set(origins.flatMap((k) => Object.keys(product.buyers[k])));
  const nodes = [];
  for (const code of buyers) {
    if (!areas[code]) continue;
    const parts = origins
      .filter((k) => k !== code)
      .map((origin) => ({ origin, share: product.buyers[origin][code]?.[1] }));
    const value = Math.min(100, sum(parts.map((p) => p.share ?? 0)));
    const partial = parts.some((p) => p.share == null);
    nodes.push({
      ...center(code),
      parts,
      key: code,
      value,
      partial,
      day: String(product.year),
      label: (partial ? "≥ " : "") + number(value) + "%",
    });
  }
  return { exporters, origins, nodes: nodes.sort(byValue) };
}

export function measureView(id, lens, params, data, product, climate) {
  const title = extraLenses(id)[lens];
  if (!title) return null;
  const raw = data[lens];
  const result = (nodes, hint, source, href, description, rest = {}) => ({
    title,
    nodes,
    hint,
    source,
    href,
    description,
    missing: raw == null && lens !== "exposure",
    ...rest,
  });
  switch (lens) {
    case "exposure": {
      const { exporters, origins, nodes } = exposure(product, params.get("origins")?.split(","));
      return result(
        nodes,
        "Import value · " + product.year,
        "UN Comtrade",
        "https://comtradeplus.un.org/",
        product.product +
          " · HS " +
          product.hs +
          ". Share of each buyer’s reported imports by value. ≥ marks missing partner reports. Domestic output is excluded.",
        { origins, exporters },
      );
    }
    case "shipments": {
      const nodes = (raw || [])
        .filter((p) => p.id === id && regions[p.region])
        .map((p) => {
          const [lat, lon] = regions[p.region];
          const partners = Object.entries(p.dest)
            .map(([name, v]) => [name, sum(v.slice(-4))])
            .filter(([, v]) => v)
            .sort((a, b) => b[1] - a[1]);
          const picked =
            params.get("point") === p.region && params.get("buyer")
              ? partners.find(([name]) => destinationCode(name) === params.get("buyer"))
              : null;
          const destination = picked ? destinationCode(picked[0]) : null;
          const series = p.days.map((d, i) => [
            d,
            picked ? p.dest[picked[0]][i] : sum(Object.values(p.dest).map((v) => v[i])),
          ]);
          const value = sum(series.slice(-4).map((r) => r[1]));
          return {
            ...seriesPoint(
              p.region,
              { lat, lon, name: p.region, partners, destination, code: "USA" },
              series,
              "t",
            ),
            value,
            label: number(value) + " t",
          };
        })
        .sort(byValue);
      return result(
        nodes,
        "US · 4 weeks",
        "USDA FGIS",
        "https://agtransport.usda.gov/Exports/Grain-Inspections/sruw-w49i",
        "US export inspections by region and declared destination. Markers are approximate. Inspections do not confirm delivery.",
      );
    }
    case "cash": {
      const nodes = (raw || [])
        .filter((r) => r.id === id && districts[r.place])
        .map((r) => {
          const [lat, lon] = districts[r.place];
          return {
            ...r,
            lat,
            lon,
            key: r.place,
            code: "USA",
            name: r.place,
            value: r.basis,
            label: plus(r.basis, 2) + "¢",
          };
        })
        .sort(byValue);
      return result(
        nodes,
        "Illinois · ¢/bu",
        "USDA AMS",
        "https://www.ams.usda.gov/mnreports/ams_3192.pdf",
        "Current delivery basis in cents per bushel. Average cash bid less the matching CBOT settlement. Approximate reporting regions.",
      );
    }
    case "greenness": {
      const nodes = climate.points
        .flatMap((p, i) => {
          if (!p.goods.includes(id)) return [];
          const key = "site" + i,
            series = raw?.[key] ?? [];
          const [day, ndvi, mean, pixels, years] = series.at(-1) ?? [];
          const value = day ? ndvi - mean : null;
          return [
            {
              ...p,
              key,
              series,
              day,
              ndvi,
              mean,
              years,
              pixels,
              forecast: data.forecast?.[key],
              value,
              label: day ? plus(value, 3) + " NDVI" : "No clear sample",
            },
          ];
        })
        .sort((a, b) => (a.value ?? 2) - (b.value ?? 2));
      return result(
        nodes,
        "NDVI anomaly",
        "NASA MOD13Q1",
        "https://modis.ornl.gov/documentation.html",
        "Vegetation near each site versus the same 16-day period in prior years. Includes other land cover. Greenness alone cannot establish yield.",
        { rating: data.progress?.[crops[id]]?.at(-1), crop: crops[id] },
      );
    }
    case "hazards": {
      const nodes = (raw || [])
        .filter((p) => p.cells[id])
        .map((p) => ({ ...p, value: p.cells[id], label: number(p.cells[id]) + " cells", day: p.end }))
        .sort((a, b) => b.end.localeCompare(a.end));
      return result(
        nodes,
        "21-day scan",
        "GDACS",
        "https://www.gdacs.org/",
        "Up to 18 alerts each for floods, fires and cyclones. Overlap with " +
          (id === "oil" ? "mapped oil field symbols (GEM)" : "estimated crop area (MapSPAM 2020)") +
          " counts grid cells, not damaged area or lost output.",
      );
    }
    case "maritime": {
      const types = { total: "All ships", dry_bulk: "Dry bulk", tanker: "Tankers" };
      const type = Object.hasOwn(types, params.get("traffic"))
        ? params.get("traffic")
        : ["gas", "oil"].includes(id)
          ? "tanker"
          : "dry_bulk";
      const nodes = (raw || [])
        .map((p) => {
          const counts = p[type],
            value = sum(counts.slice(-2)),
            mean = sum(counts.slice(0, -2)) / 5;
          const series = counts.map((n, i) => [
            new Date(Date.parse(p.end) - 604800000 * (counts.length - 1 - i)).toISOString().slice(0, 10),
            n,
          ]);
          return { ...p, series, value, mean, day: p.end, label: relative(value, mean) };
        })
        .sort(byValue);
      return result(
        nodes,
        types[type] + " · 14d",
        "IMF PortWatch",
        "https://portwatch.imf.org/",
        "Transits over 14 days versus the previous 70 days at the same rate. Vessel type does not identify cargo.",
        { types, type },
      );
    }
    case "storage": {
      const r = raw?.[id];
      return result(
        r
          ? [
              seriesPoint(
                "USA",
                {
                  ...r,
                  ...center("USA"),
                  name: id === "oil" ? "US commercial crude" : "Lower 48 working gas",
                },
                r.series,
                id === "oil" ? "kbbl" : "Bcf",
              ),
            ]
          : [],
        "Weekly stocks",
        "US EIA",
        r?.url,
        "Weekly inventory versus the same week in the prior five years. " +
          (id === "oil"
            ? "Thousand barrels, excluding the strategic reserve."
            : "Billion cubic feet of working gas in underground storage."),
      );
    }
    case "pipes":
      return result(
        (raw || []).map((r) => seriesPoint(r.key, r, r.series, "GWh/d")).sort(byValue),
        "Gas · daily",
        "ENTSOG",
        "https://transparency.entsog.eu/",
        "Physical gas flow at selected entry points in Europe. Daily values are provisional.",
      );
    case "crude":
      return result(
        Object.entries(raw || {})
          .filter(([code]) => areas[code])
          .map(([code, s]) => seriesPoint(code, center(code), s, "kb/d"))
          .sort(byValue),
        "Monthly · kb/d",
        "JODI Oil",
        "https://www.jodidata.org/oil/database/overview.aspx",
        "Reported crude exports in thousand barrels per day. Reporting months vary by country.",
      );
    case "mining":
      return result(
        (raw || []).map((r) => seriesPoint(r.name, { ...r, code: "CHL" }, r.series, "t")).sort(byValue),
        "Chile · monthly",
        "Cochilco",
        "https://www.cochilco.cl/",
        "Monthly copper production at selected operations. Locations are approximate.",
      );
    case "fields":
      return result(
        (raw || [])
          .map((r) =>
            seriesPoint(
              r.name,
              { ...r, code: "NOR" },
              r.series.map(([month, oil, gas]) => [month, id === "oil" ? oil : gas]),
              id === "oil" ? "M Sm³" : "bn Sm³",
            ),
          )
          .sort(byValue),
        "Norway · monthly",
        "Norwegian Offshore Directorate",
        "https://factpages.sodir.no/en/field/TableView/Production/Saleable/Monthly",
        "Saleable " +
          (id === "oil" ? "oil in million" : "gas in billion") +
          " standard cubic metres at selected fields. Locations are approximate.",
      );
    case "mills_now": {
      const last = raw?.at(-1);
      const nodes = Object.keys(last?.states || {})
        .filter((k) => states[k])
        .map((k) => {
          const [name, lat, lon] = states[k];
          const series = raw.filter((p) => p.states[k]).map((p) => [p.day, p.states[k][1]]);
          return seriesPoint(k, { name, lat, lon, code: "BRA", cane: last.states[k][0] }, series, "t");
        });
      return result(
        nodes.sort(byValue),
        "Brazil · season",
        "Brazil MAPA",
        last?.url,
        "Cumulative sugar output by state this season. Markers represent reporting areas.",
      );
    }
    case "retail": {
      const nodes = [];
      for (const code of new Set((raw || []).filter((r) => r.id === id).map((r) => r.code))) {
        if (!areas[code]) continue;
        const items = raw.filter((r) => r.id === id && r.code === code).sort((a, b) => b.count - a.count);
        const item = items.find((r) => r.product + " " + r.unit === params.get("item")) || items[0];
        const base = item.series.find(([d]) => d === item.start)[1];
        const node = seriesPoint(code, { ...center(code), ...item, items, base }, item.series, item.unit);
        nodes.push({ ...node, label: relative(node.value, base) });
      }
      return result(
        nodes,
        "Local prices",
        "WFP via HDX",
        "https://data.humdata.org/organization/wfp",
        "Median retail prices in local currency. Each comparison uses the same markets at both dates. Products and units vary.",
      );
    }
    case "releases":
      return result(
        [],
        "USDA · WASDE",
        "USDA WASDE",
        "https://www.usda.gov/oce/commodity/wasde",
        "World output estimates for the same season compared with the previous report. Price change is from the previous close to the release-day close. Other news can move prices.",
        { reports: (raw || []).filter((r) => r.values[id]) },
      );
  }
}
