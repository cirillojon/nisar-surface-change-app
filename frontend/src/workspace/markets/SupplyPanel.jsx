import { useRecords } from "./useMarketFeeds.js";
import { useState } from "react";
import { ArrowLeft, ChevronRight, ExternalLink } from "lucide-react";
import { CountryFlag } from "./MarketSummary.jsx";
import { areas, markets, dateLabel, eventsFor } from "./model.js";
import {
  buyersFor,
  changePct,
  climate,
  compactValue,
  goodsName,
  lensPatch,
  mills,
  pct,
  pointsFor,
  ranking,
  revisions,
  signed,
  sourceLinks,
  supply,
  thresholds,
  total,
  season,
  unit,
} from "./intelligence.js";
import seasons from "./seasons.json";
import macro from "./economics.json";
import positions from "./positioning.json";

export function Source({ href, children }) {
  return (
    <a target="_blank" href={href} rel="noreferrer">
      {children} <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}

export function Choice({ choices, selected, onSelect, label }) {
  return (
    <div className="segmented mi-choice" role="group" aria-label={label}>
      {choices.map(([key, text]) => (
        <button key={key} aria-pressed={selected === key} onClick={() => onSelect(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, children }) {
  return (
    <div className="mi-stat">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

export function LocationName({ code }) {
  return (
    <span className="mk-country-name">
      <CountryFlag code={code} />
      {areas[code].name}
    </span>
  );
}

function Bars({ values, label }) {
  const max = Math.max(...values.map(Math.abs), 1);
  return (
    <div className="mi-bars" role="img" aria-label={label}>
      {values.map((v, i) => (
        <span
          key={i}
          title={v.toLocaleString("en-US")}
          style={{ height: Math.max(2, (100 * Math.abs(v)) / max) + "%" }}
          data-negative={v < 0}
        />
      ))}
    </div>
  );
}

const states = {
  SP: "São Paulo",
  Other: "Rest of region",
  MG: "Minas Gerais",
  GO: "Goiás",
  PR: "Paraná",
  MS: "Mato Grosso do Sul",
  MT: "Mato Grosso",
  ES: "Espírito Santo",
  RJ: "Rio de Janeiro",
  RS: "Rio Grande do Sul",
};
export function Mills({ view, change }) {
  const col = view.field;
  const [last, now] = mills.values["Tot."].map((v) => v[col]);
  const scale = Math.max(
    ...Object.keys(states).map((c) => Math.abs(mills.values[c][1][col] - mills.values[c][0][col])),
  );
  const line = (code) => {
    const [a, b] = mills.values[code].map((v) => v[col]);
    return (
      <div className="mi-state" key={code}>
        <div className="mi-table">
          <span>{states[code]}</span>
          <span>
            {b > a ? "+" : ""}
            {compactValue(b - a)} t
          </span>
          <strong>{changePct(b, a)}</strong>
        </div>
        <div className="mi-difference" aria-hidden="true">
          <i data-fall={a > b} style={{ width: (50 * Math.abs(b - a)) / scale + "%" }} />
        </div>
      </div>
    );
  };
  return (
    <section className="mk-block mi-data">
      <h3>
        Center-South Brazil <b>{changePct(now, last)}</b>
      </h3>
      <small>Sep 16–30 · reported Oct 15, 2026</small>
      <Choice
        label="Mill measure"
        choices={[
          [1, "Sugar output"],
          [0, "Cane crushed"],
        ]}
        selected={col}
        onSelect={(i) => change({ field: i ? null : "cane" }, true)}
      />
      <Stat label="2025">{last.toLocaleString("en-US")} t</Stat>
      <Stat label="2026">{now.toLocaleString("en-US")} t</Stat>
      <small>Change from 2025 · tonnes</small>
      {line("SP")}
      {line("Other")}
      <details>
        <summary>Other states & sources</summary>
        {Object.keys(states).slice(2).map(line)}
        <details>
          <summary>Exact state totals</summary>
          {Object.entries(states).map(([k, label]) => (
            <div className="mi-season" key={k}>
              <strong>{label}</strong>
              {mills.values[k].map((vals, i) => (
                <Stat key={i} label={2025 + i}>
                  {vals[col].toLocaleString("en-US")} t
                </Stat>
              ))}
            </div>
          ))}
        </details>
        <small>Difference between cumulative ministry totals. Revisions can affect the interval.</small>
        {mills.urls.map((url, i) => (
          <Source href={url} key={url}>
            Sep {i % 2 ? 30 : 15}, {i < 2 ? 2025 : 2026}
          </Source>
        ))}
      </details>
    </section>
  );
}

function CropCalendar({ id, code }) {
  const coverage = (useRecords().seasons || seasons)[id]?.[code];
  if (!coverage) return null;
  const format = (d) => dateLabel("2000-" + d, false);
  return (
    <details className="mk-block mi-data">
      <summary>Crop calendar</summary>
      {coverage.map(([zone, from, to, start, end, updated], i) => (
        <section className="mi-season" key={i}>
          <strong>{zone}</strong>
          <Stat label="Sowing">
            {format(from)} – {format(to)}
          </Stat>
          <Stat label="Harvest">
            {format(start)} – {format(end)}
          </Stat>
          <small>FAO · updated {updated} (day/month/year)</small>
        </section>
      ))}
      <Source href="https://mtdp.fao.org/?tab=crop-calendar">FAO · usual planting windows</Source>
    </details>
  );
}

function Vintage({ id }) {
  const vintage = (useRecords().supply || supply)[id][1];
  const month = vintage.month.toString().padStart(2, "0");
  return (
    <Source href={sourceLinks.psd}>
      USDA PSD ·{" "}
      {new Date(
        (vintage.published_year ?? vintage.year ?? 2026) + "-" + month + "-01T00:00Z",
      ).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })}
    </Source>
  );
}

function Balance({ id, code, explore }) {
  const records = useRecords();
  const data = (records.supply || supply)[id];
  const latest = records.releases?.find((r) => r.values[id]);
  const revision = latest?.values[id]?.slice(1) ?? revisions[id];
  if (!data) return null;
  const [last, now] = data.map((year) => (code ? year.areas[code] : year.world));
  if (!now) return null;
  const u = unit(id);
  const stockRatio = (v) => (v?.[4] ? pct((v[3] * 100) / v[4]) : "—");
  return (
    <details className="mk-block mi-data">
      <summary>Supply & stocks · {season(data[1].year)}</summary>
      <small>
        {goodsName[id] || markets[id][0]} · {code ? areas[code].name : "World"} · {u}
      </small>
      <div className="mi-table mi-head">
        <span>Season</span>
        <span>{season(data[0].year ?? 2025).slice(2)}</span>
        <span>{season(data[1].year).slice(2)}</span>
      </div>
      {["Output", "Exports", "Imports", "End stocks", "Use", "Stocks / use"].map((label, i) => (
        <div key={label} className="mi-table">
          <span>{label}</span>
          {[last, now].map((v, k) => (
            <span key={k}>{i === 5 ? stockRatio(v) : v ? compactValue(1000 * v[i]) : "—"}</span>
          ))}
        </div>
      ))}
      {code && (
        <>
          <Stat label="World production">{pct((100 * now[0]) / data[1].world[0])}</Stat>
          <Stat label="World exports">{pct((100 * now[1]) / data[1].world[1])}</Stat>
        </>
      )}
      {revision && (
        <>
          <Stat label="World forecast revision">{changePct(revision[1], revision[0])}</Stat>
          <small>
            {latest?.values[id][0] || "Nov → Dec"} · {revision.join(" → ")} million {u}.{" "}
            <Source href={latest?.url || sourceLinks.wasde}>
              {latest ? dateLabel(latest.day, false) : "Dec 10"} WASDE
            </Source>
            {latest && (
              <button className="mk-row" onClick={() => explore(lensPatch("releases"))}>
                Report history <ChevronRight size={15} />
              </button>
            )}
          </small>
        </>
      )}
      <small>
        Local marketing years. Stocks relative to domestic use. Forecasts can change. EU members are
        aggregated.
      </small>
      <Vintage id={id} />
      <button className="mk-row" onClick={() => explore(lensPatch("exports"))}>
        Compare world exports <ChevronRight size={16} />
      </button>
    </details>
  );
}

function Economy({ id, code }) {
  const { economics: econ = macro, positioning: cotData = positions } = useRecords();
  const row = econ.areas[code];
  const cot = !code && cotData[id];
  if (!row && !cot) return null;
  return (
    <details className="mk-block mi-data">
      <summary>{code ? "Currency & economy" : "Fund positioning"}</summary>
      {cot && (
        <>
          <small>Managed money · futures only · {dateLabel(cot.day)}</small>
          <Stat label="Net contracts">{cot.net.toLocaleString("en-US")}</Stat>
          <Stat label={"Since " + dateLabel(cot.prev, false)}>
            {cot.change > 0 ? "+" : ""}
            {cot.change.toLocaleString("en-US")}
          </Stat>
          <Stat label="Net / open interest">{signed((100 * cot.net) / cot.oi)}%</Stat>
          <Bars values={cot.weekly} label="Last twelve weekly net positions" />
          <small>
            12 reports · amber marks net short. Net share was at or above {cot.percentile}% of {cot.count}{" "}
            weekly readings since Jan 2024.
          </small>
          <Source href={sourceLinks.cot}>CFTC · disaggregated</Source>
        </>
      )}
      {row?.fx && (
        <>
          <Stat label="1 USD">
            {row.fx[1]} {row.fx[0]}
          </Stat>
          <Stat label={"Since " + dateLabel(econ.start)}>{changePct(row.fx[1], row.fx[2])}</Stat>
          <Source href={"https://api.frankfurter.dev/v1/" + econ.end + "?base=USD&symbols=" + row.fx[0]}>
            Frankfurter · {dateLabel(econ.end)}
          </Source>
        </>
      )}
      {row?.gdp && <Stat label={"Real GDP growth · " + row.gdp[0]}>{row.gdp[1]}%</Stat>}
      {row?.cpi && <Stat label={"CPI inflation · " + row.cpi[0]}>{row.cpi[1]}%</Stat>}
      {(row?.cpi || row?.gdp) && (
        <Source href={"https://data.worldbank.org/country/" + code}>World Bank · annual</Source>
      )}
    </details>
  );
}

const reports = [
  [
    "USDA WASDE",
    "https://www.usda.gov/oce/commodity/wasde",
    Object.keys(revisions),
    "2027-01-12 2027-02-10 2027-03-10 2027-04-09 2027-05-12 2027-06-11 2027-07-09 2027-08-12 2027-09-10 2027-10-08 2027-11-10 2027-12-10",
  ],
  [
    "CFTC positions",
    "https://www.cftc.gov/MarketReports/CommitmentsofTraders/ReleaseSchedule/index.htm",
    Object.keys(positions),
    "2026-12-16 2026-12-18 2026-12-23 2026-12-30 2027-01-04 2027-01-06 2027-01-08 2027-01-13 2027-01-15 2027-01-20 2027-01-22 2027-01-27 2027-01-29",
  ],
  [
    "EIA oil inventories",
    "https://www.eia.gov/petroleum/supply/weekly/schedule.php",
    ["oil"],
    "2026-12-16 2026-12-23 2026-12-30",
  ],
  ["EIA gas storage", "https://ir.eia.gov/ngs/schedule.html", ["gas"], "2026-12-17 2026-12-23 2026-12-31"],
];

function Calendar({ id }) {
  const { calendar } = useRecords();
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = reports
    .filter((r) => r[2].includes(id))
    .map(([title, url, , days]) => [
      title,
      url,
      (calendar?.[title] || days.split(" ")).find((d) => d >= today),
    ]);
  if (!upcoming.length) return null;
  return (
    <details className="mk-block mi-data">
      <summary>Release calendar</summary>
      {upcoming.map(([title, url, day]) => (
        <Stat key={title} label={<Source href={url}>{title}</Source>}>
          {day ? dateLabel(day) : "Schedule ↗"}
        </Stat>
      ))}
      <small>Scheduled publication dates. Check the publisher for changes.</small>
    </details>
  );
}

export function Reports({ id }) {
  return (
    <>
      <Economy id={id} />
      <Calendar id={id} />
    </>
  );
}

export function LocalReading({ view, explore }) {
  const { id, code, records } = view;
  const local = pointsFor(id, "conditions", records).find((p) => p.code === code);
  const port = pointsFor(id, "ports", records).find((p) => p.code === code);
  const node = local || port;
  const end = local ? records.conditions?.end : port?.end;
  if (!node)
    return (
      <button className="mk-row fs-local" onClick={() => explore(lensPatch("trade", code))}>
        <span>
          {areas[code].name} trade<small>Reported exports · {view.product.year} · UN Comtrade</small>
        </span>
        <ChevronRight size={15} />
      </button>
    );
  return (
    <button
      className="mk-row fs-local"
      onClick={() => explore(lensPatch(local ? "conditions" : "ports", null, node.key))}
    >
      <span>
        {node.name}
        <small>
          {local ? "30d rain vs seasonal mean" : "All cargo · 14d vs 70d"}
          {end && <span> · {dateLabel(end)}</span>}
        </small>
      </span>
      <strong>{signed(node.diff)}%</strong>
      <ChevronRight size={15} />
    </button>
  );
}
export function Context({ view, explore, change }) {
  const { id, code } = view;
  const product = view.product;
  const relevant = ["conditions", "ports"]
    .flatMap((lens) =>
      pointsFor(id, lens, view.records)
        .filter((p) => !code || p.code === code)
        .map((p) => ({ ...p, lens })),
    )
    .sort((a, b) => a.diff - b.diff);
  const top = ranking(id, "trade", view.records).slice(0, 3);
  return (
    <>
      {code === "BRA" && id === "sugar" && <Mills view={view} change={change} />}
      <Balance id={id} code={code} explore={explore} />
      <button className="mk-row mi-entry" onClick={() => explore(lensPatch("trade", code))}>
        <span>
          {code ? "Trade partners" : "Export concentration"}
          <small>Export value · {product.year}</small>
        </span>
        <strong>
          {code
            ? product.exports[code]
              ? "$" + compactValue(product.exports[code])
              : "Coverage"
            : "Top 3 · " + pct(100 * total(top.map((t) => t.share)))}
        </strong>
        <ChevronRight size={15} />
      </button>
      {relevant.length > 0 && (
        <details className="mk-block mi-data">
          <summary>Conditions & ports · {relevant.length}</summary>
          {relevant.map((p) => (
            <button key={p.key} className="mk-row" onClick={() => explore(lensPatch(p.lens, null, p.key))}>
              <span>
                {p.name}
                <small>
                  {p.lens === "ports" ? "Port exports · 14d vs 70d" : "Rain · 30d vs seasonal mean"}
                </small>
              </span>
              <strong>{signed(p.diff)}%</strong>
            </button>
          ))}
          <small>Sorted by percentage change. Selected locations only.</small>
        </details>
      )}

      {code && !relevant.length && <small>No local port or weather sample for {markets[id][0]}.</small>}

      {code && <CropCalendar id={id} code={code} />}
      {code && <Economy id={id} code={code} />}
    </>
  );
}

function Partners({ view, change, explore, locate, onHighlight }) {
  const { id, code, buyer, order } = view;
  const [expanded, setExpanded] = useState(false);
  const product = view.product;
  const rows = buyersFor(id, code, order, view.records);
  const selected = rows.find((r) => r.buyer === buyer) ?? rows[0];
  const incoming = Object.keys(product.buyers).filter((origin) => product.buyers[origin][code]);
  return (
    <>
      <button className="mk-back" onClick={() => explore(lensPatch("trade"))}>
        <ArrowLeft size={14} /> All exporters
      </button>
      <h2>
        <LocationName code={code} />
      </h2>
      <small>
        {product.product} · HS {product.hs} · {product.year}
      </small>
      <Stat label="Reported exports">
        {product.exports[code] ? "$" + compactValue(product.exports[code]) : "No figure"}
      </Stat>
      {selected && (
        <section className="mi-focus">
          <button
            className="mk-row"
            onClick={() => (buyer ? locate(buyer) : explore({ buyer: selected.buyer }))}
          >
            <LocationName code={selected.buyer} />
            <ChevronRight size={15} />
          </button>
          <Stat label="From this origin">{"$" + compactValue(selected.usd)}</Stat>
          <Stat label="Share of buyer’s imports">{pct(selected.percent)}</Stat>
          <Stat label="Net weight">
            {selected.tonnes
              ? (selected.estimated ? "≈ " : "") + compactValue(selected.tonnes) + " t"
              : "Unavailable"}
          </Stat>
          <small>
            {buyer
              ? "Schematic link · route unknown"
              : order === "volume"
                ? "Top buyer by reported weight"
                : "Highest sourcing share"}
          </small>
        </section>
      )}
      {rows.length ? (
        <>
          <h3>
            Buyers <small>{rows.length} reporting markets</small>
          </h3>
          <Choice
            label="Rank buyers by"
            selected={order}
            choices={[
              ["volume", "Volume"],
              ["reliance", "Dependence"],
            ]}
            onSelect={(rank) => change({ rank }, true)}
          />
          <small className="mi-sort-key">
            {order === "volume"
              ? "Net weight · ≈ estimated · — unavailable"
              : "Share of import value from this origin"}
          </small>
          {rows.slice(0, expanded ? rows.length : 8).map((row) => (
            <button
              className="mk-row mi-partner"
              key={row.buyer}
              aria-pressed={row.buyer === buyer}
              onPointerEnter={() => onHighlight(row.buyer)}
              onPointerLeave={() => onHighlight(null)}
              onFocus={() => onHighlight(row.buyer)}
              onBlur={() => onHighlight(null)}
              onClick={() => explore({ buyer: row.buyer === buyer ? null : row.buyer })}
            >
              <LocationName code={row.buyer} />
              <strong>
                {order === "reliance"
                  ? pct(row.percent)
                  : row.tonnes
                    ? (row.estimated ? "≈ " : "") + compactValue(row.tonnes) + " t"
                    : "—"}
              </strong>
            </button>
          ))}
          {rows.length > 8 && (
            <button className="mk-back" onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show fewer" : "All " + rows.length + " buyers"}
            </button>
          )}
        </>
      ) : (
        <p>Buyer detail covers six leading mapped exporters. There is no buyer breakdown here.</p>
      )}
      {incoming.length > 0 && (
        <details className="mk-block">
          <summary>Suppliers to {areas[code].name}</summary>
          <small>Import value share from covered origins</small>
          {incoming
            .sort((a, b) => product.buyers[b][code][1] - product.buyers[a][code][1])
            .map((origin) => (
              <button
                className="mk-row"
                key={origin}
                onClick={() => explore({ ...lensPatch("trade", origin), buyer: code })}
              >
                <LocationName code={origin} />
                <strong>{pct(product.buyers[origin][code][1])}</strong>
              </button>
            ))}
        </details>
      )}
      <button className="mk-row" onClick={() => locate(code)}>
        Local production <ChevronRight size={16} />
      </button>
      <small>
        Buyer reports can differ from exporter totals. Missing partners are excluded.{" "}
        <Source href={sourceLinks.trade}>UN Comtrade</Source>
      </small>
    </>
  );
}

export function PortContext({ signal, fallback = false }) {
  // Use the same complete weeks as the map, ending at the inspected observation.
  const rows = signal.series.slice(-12);
  if (
    rows.length !== 12 ||
    rows.some((r, i) => i && Date.parse(r[0]) - Date.parse(rows[i - 1][0]) !== 7 * 86400000)
  )
    return fallback ? <small>12 consecutive weeks are needed for the 14-day comparison.</small> : null;
  const prior = total(rows.slice(0, 10).map((r) => r[1])) / 70;
  const recent = total(rows.slice(-2).map((r) => r[1])) / 14;
  if (!prior || !Number.isFinite(recent)) return null;
  return (
    <div className="fs-port">
      <small>All cargo · tonnes per day</small>
      {[
        [14, recent],
        [70, prior],
      ].map(([n, value]) => (
        <div key={n}>
          <span>
            {n === 14 ? "Last" : "Prior"} {n}d
          </span>
          <i aria-hidden="true">
            <b style={{ width: (100 * value) / Math.max(prior, recent) + "%" }} />
          </i>
          <span>{Math.round(value).toLocaleString("en-US")}</span>
        </div>
      ))}
      <p>
        The 14-day average was{" "}
        <strong>
          {Math.abs(100 * (recent / prior - 1)).toFixed(1)}% {recent >= prior ? "above" : "below"}
        </strong>{" "}
        the previous 70 days.
      </p>
    </div>
  );
}
function PortReadings({ node }) {
  return (
    <>
      <small>14 days to {dateLabel(node.end)} · all cargo</small>
      <Bars values={node.weekly} label="Twelve weekly export totals in tonnes" />
      <small>Weekly exports · last two weeks highlighted</small>
      <Stat label="Latest week vs previous">{changePct(node.weekly.at(-1), node.weekly.at(-2))}</Stat>
      <Stat label="Daily exports · 14 days">{compactValue(node.now)} t</Stat>
      <Stat label="Previous 70 days">{compactValue(node.usual)} t</Stat>
      <Stat label="Vessel calls · 14 days">{node.calls.toLocaleString("en-US")}</Stat>
      <Stat label="14d vs prior 70d">{signed(node.diff)}%</Stat>
      <p>
        {node.diff <= thresholds.port ? "Activity flag" : "No activity flag"} · flagged at a 50% drop.
        Vessel-based estimates cover all exports. Cargo mix and any disruption are unconfirmed.
      </p>
      <Source href={sourceLinks.ports}>IMF PortWatch · daily estimates</Source>
    </>
  );
}

function Conditions({ node, id }) {
  const { conditions: weather = climate, seasons: calendar = seasons } = useRecords();
  return (
    <>
      <small>
        {dateLabel(weather.start, false)} – {dateLabel(weather.end)}
      </small>
      <div className="mi-table mi-head">
        <span>30 days</span>
        <span>10y avg.</span>
        <span>{weather.end.slice(0, 4)}</span>
      </div>
      <div className="mi-table">
        <span>Rain · mm</span>
        <span>{node.usualRain}</span>
        <span>{node.rain}</span>
      </div>
      <div className="mi-table">
        <span>Air · °C</span>
        <span>{node.usualTemp}</span>
        <span>{node.temp}</span>
      </div>
      <Stat label="Rain anomaly">{signed(node.diff)}%</Stat>
      <small>
        {node.diff <= thresholds.rain ? "Dry flag" : "No dry flag"} · threshold 50% below the same dates.
        Grid cell at {node.lat}°, {node.lon}°.
      </small>
      <Source href={sourceLinks.era}>ERA5 via Open-Meteo</Source>
      <Stat label="Agricultural drought risk">{node.drought || "Unclassified"}</Stat>
      <Source href={sourceLinks.drought}>Copernicus GDO · {dateLabel(weather.drought)}</Source>
      <Stat label="Heat detections · 50 km">{node.fires}</Stat>
      <Source href={sourceLinks.firms}>
        NASA FIRMS · {dateLabel(weather.firestart, false)} – {dateLabel(weather.fireend)}
      </Source>
      <p>
        NOAA-20 VIIRS, nominal or high confidence. Repeat detections and non-fire heat sources are possible.
        These samples cannot measure crop loss.
      </p>
      {id === "sugar" && node.code === "BRA" && (
        <small>
          Center-South milling typically runs from April into November.{" "}
          <Source href="https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=Sugar+Semi-annual_Brasilia_Brazil_BR2025-0039.pdf">
            USDA Brazil
          </Source>
        </small>
      )}
      <CropCalendar id={id} code={node.code} />
      {!calendar[id]?.[node.code] && (
        <Source href="https://mtdp.fao.org/?tab=crop-calendar">FAO crop calendars</Source>
      )}
    </>
  );
}

export function LensPanel(props) {
  const { view, change, explore, locate, open, onHighlight, highlight } = props;
  const { id, lens, nodes, node, code } = view;
  const forecast = view.records.supply || supply;
  const period = season(forecast[id]?.[1].year);
  const [expanded, setExpanded] = useState(false);
  if (code && lens === "trade") return <Partners {...props} />;
  if (code) {
    const col = lens === "exports" ? 1 : 0;
    const current = forecast[id][1];
    const values = current.areas[code];
    return (
      <>
        <button className="mk-back" onClick={() => explore({ country: null })}>
          <ArrowLeft size={14} /> World {lens}
        </button>
        <h2>
          <LocationName code={code} />
        </h2>
        <small>
          {goodsName[id] || markets[id][0]} · forecast {period}
        </small>
        <Choice
          label={"USDA " + period + " forecast"}
          choices={[
            ["output", "Production"],
            ["exports", "Exports"],
          ]}
          selected={lens}
          onSelect={(key) => change({ lens: key, country: code })}
        />
        {values ? (
          <>
            <Stat label={"Share of world " + lens}>{pct((100 * values[col]) / current.world[col])}</Stat>
            <Stat label="Volume">
              {compactValue(values[col] * 1000)} {unit(id)}
            </Stat>
          </>
        ) : (
          <p>No separate USDA forecast for this country.</p>
        )}
        <Vintage id={id} />
        <button className="mk-row" onClick={() => locate(code)}>
          View {markets[id][3].toLowerCase()} geography <ChevronRight size={16} />
        </button>
        <Context {...{ view, open, change, explore }} />
      </>
    );
  }
  if (nodes.length) {
    const port = lens === "ports";
    if (node) {
      const local = eventsFor({ id, code: node.code }).filter((e) => e.goods.includes(id));
      return (
        <div className="mi-data">
          <button className="mk-back" onClick={() => explore({ point: null })}>
            <ArrowLeft size={14} /> {port ? "All ports" : "All samples"}
          </button>
          <h2>{node.name}</h2>
          <button className="mk-row" onClick={() => locate(node.code)}>
            <LocationName code={node.code} />
            <ChevronRight size={16} />
          </button>
          {port ? <PortReadings node={node} /> : <Conditions id={id} node={node} />}
          {local.length > 0 && (
            <>
              <h3>History in {areas[node.code].name}</h3>
              {local.map((e) => (
                <button className="mk-row" key={e.id} onClick={() => open(e)}>
                  {e.title}
                  <small>{dateLabel(e.day)}</small>
                </button>
              ))}
            </>
          )}
        </div>
      );
    }
    return (
      <>
        <h2>{port ? "Port activity" : "Growing conditions"}</h2>
        <small>
          {port
            ? "All exports · 14 days to " + dateLabel(nodes[0]?.end) + " vs previous 70"
            : "Rain · 30 days to " +
              dateLabel((view.records.conditions || climate).end) +
              " vs 10-year mean"}
        </small>
        {nodes.map((p) => (
          <button
            className="mk-row mi-entry"
            key={p.key}
            data-linked={highlight === p.key}
            onPointerEnter={() => onHighlight(p.key)}
            onPointerLeave={() => onHighlight(null)}
            onFocus={() => onHighlight(p.key)}
            onBlur={() => onHighlight(null)}
            onClick={() => explore({ point: p.key })}
          >
            <span>
              {p.name}
              <small>
                {areas[p.code].name}
                {p.diff <= -50 ? " · Flagged" : ""}
              </small>
            </span>
            <strong>{signed(p.diff)}%</strong>
            <ChevronRight size={15} />
          </button>
        ))}
        <p>
          {port
            ? "Selected ports in producing or trading countries. Figures cover all cargo."
            : "Selected growing regions. Rain anomalies describe a point, not national output."}{" "}
          A drop of 50% triggers a flag for review.
        </p>
        <Source href={port ? sourceLinks.ports : sourceLinks.era}>
          {port ? "IMF PortWatch" : "ERA5 via Open-Meteo"}
        </Source>
      </>
    );
  }
  const un = lens === "trade";
  const product = view.product;
  const rows = ranking(id, lens, view.records);
  const top = total(rows.slice(0, 3).map((r) => r.share));
  return (
    <>
      <h2>{un ? product.product : goodsName[id] || markets[id][0]}</h2>
      {un ? (
        <small>
          HS {product.hs} · share of reported exports by value · {product.year}
        </small>
      ) : (
        <Choice
          label={"USDA " + period + " forecast"}
          choices={[
            ["output", "Production"],
            ["exports", "Exports"],
          ]}
          selected={lens}
          onSelect={(key) => change(lensPatch(key))}
        />
      )}
      {un && (
        <button className="mk-row" onClick={() => explore(lensPatch("exposure"))}>
          Compare supplier exposure <ChevronRight size={16} />
        </button>
      )}
      <Stat label={un ? "Reported value" : period + " world forecast"}>
        {un
          ? "$" + compactValue(product.total)
          : compactValue(forecast[id][1].world[lens === "exports" ? 1 : 0] * 1000) + " " + unit(id)}
      </Stat>
      <Stat label="Top 3 mapped countries">{pct(100 * top)}</Stat>
      <div className="mi-concentration" aria-hidden="true">
        {rows.slice(0, 3).map((row) => (
          <i key={row.code} style={{ width: row.share * 100 + "%" }} />
        ))}
      </div>
      <small>
        {un ? "Buyer detail for the six largest mapped exporters." : "Ranked by share of global volume."}
      </small>
      {rows.slice(0, expanded ? rows.length : 8).map(({ code: c, share, value }) => (
        <button
          className="mk-row mi-partner"
          key={c}
          data-linked={highlight === c}
          onPointerEnter={() => onHighlight(c)}
          onPointerLeave={() => onHighlight(null)}
          onFocus={() => onHighlight(c)}
          onBlur={() => onHighlight(null)}
          onClick={() => explore({ country: c })}
        >
          <LocationName code={c} />
          <span>
            {pct(share * 100)}
            <small>{un ? "$" + compactValue(value) : compactValue(value * 1000) + " " + unit(id)}</small>
          </span>
        </button>
      ))}
      {rows.length > 8 && (
        <button className="mk-back" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer" : "View all " + rows.length}
        </button>
      )}
      <p>
        {un
          ? product.reporters +
            " reporting exporters. Missing reports, re-exports and unmapped territories affect coverage."
          : "World totals include regional aggregates such as the EU. Only matched countries appear on the map."}
      </p>
      {un ? <Source href={sourceLinks.trade}>UN Comtrade · {product.year}</Source> : <Vintage id={id} />}
      {!un && (
        <button className="mk-row" onClick={() => explore(lensPatch("trade"))}>
          Trade partners · {product.year} <ChevronRight size={15} />
        </button>
      )}
    </>
  );
}
