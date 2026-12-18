import { useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { events, areas, dateLabel, dayNumber, priceOn } from "./model.js";
import { lensPatch, unit } from "./intelligence.js";
import { plus, relative, extraLenses, destinationCode } from "./measures.js";
import { Source, Stat, Choice, LocationName } from "./SupplyPanel.jsx";
import { CountryFlag } from "./MarketSummary.jsx";
import "./measures.css";

const escondida = events.find((e) => e.id === "escondida");
const format = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });
const when = (d) => (d?.length === 10 ? dateLabel(d) : d);
const names = {
  quotes: "Price archives",
  conditions: "Rain, drought & fires",
  ports: "PortWatch · ports",
  trade: "UN Comtrade",
  supply: "USDA supply",
  economics: "Currencies & economy",
  positioning: "CFTC positions",
  seasons: "FAO crop calendar",
  progress: "USDA crop ratings",
  forecast: "Weather forecast",
  energy: "Energy production",
  minerals: "Mine production",
  crops: "Crop production",
  calendar: "Release dates",
};
function health(status) {
  if (!status) return "Bundled snapshot";
  if (status.failed) return status.success ? "Refresh failed · retained" : "Refresh failed";
  return Date.now() - Date.parse(status.success) > status.hours * 3600000 + 1800000 ? "Check overdue" : "";
}
export function FeedStatus({ view }) {
  const { sources, id, feedError, pending } = view;
  const labels = { ...names, ...extraLenses(id) };
  const relevant = Object.entries(sources).filter(
    ([key]) =>
      labels[key] &&
      (key !== "progress" || ["rice", "wheat", "soybeans", "cotton"].includes(id)) &&
      (!["conditions", "forecast", "seasons", "crops"].includes(key) || labels.greenness) &&
      (key !== "energy" || labels.storage) &&
      (key !== "minerals" || ["copper", "lithium"].includes(id)) &&
      (key !== "supply" || view.records.supply?.[id]),
  );
  return (
    <details className="mk-block mi-data ms-status">
      <summary>Data updates</summary>
      {pending ? (
        <small>Checking sources…</small>
      ) : feedError ? (
        <small>Local feed unavailable. Showing saved data where available.</small>
      ) : (
        <>
          <small>Last successful check in UTC. Observation dates appear with each reading.</small>
          {relevant.map(([key, status]) => (
            <div className="mi-stat" key={key}>
              <span>
                {labels[key]}
                <small>
                  {health(status) ||
                    (key === "quotes" && view.records.quotes?.[id]?.cached ? "Retained archive" : null) ||
                    "Checks every " + (status.hours >= 24 ? status.hours / 24 + "d" : status.hours + "h")}
                </small>
              </span>
              <strong>{status.success ? status.success.slice(5, 16).replace("T", " ") : "—"}</strong>
            </div>
          ))}
          <small>
            Event replays and their imagery preserve the original dates. Crop areas and field outlines are
            reference maps.
          </small>
        </>
      )}
    </details>
  );
}

// A compact time plot with real gaps between acquisition dates.
function Trend({ series, unit, comparison }) {
  const [focus, setFocus] = useState(null);
  if (!series?.length) return null;
  const toTime = (d) => Date.parse(d.length === 7 ? d + "-01" : d);
  const first = toTime(series[0][0]),
    span = toTime(series.at(-1)[0]) - first;
  const x = (d) => (span ? 4 + (252 * (toTime(d) - first)) / span : 130);
  const values = series.flatMap((s) => (comparison ? [s[1], s[2]] : [s[1]]));
  const low = Math.min(...values),
    high = Math.max(...values);
  const y = (n) => (high === low ? 36 : 65 - (58 * (n - low)) / (high - low));
  const line = (k) => series.map((s) => [x(s[0]), y(s[k])].join(",")).join(" ");
  const [day, value, reference] = series[focus] || series.at(-1);
  return (
    <div className="ms-trend">
      <div>
        <span>{when(day)}</span>
        <strong>
          {format(value)} {unit}
        </strong>
      </div>
      <div className="ms-plot">
        <svg viewBox="0 0 260 72" aria-hidden="true" preserveAspectRatio="none">
          {comparison && <polyline points={line(2)} strokeDasharray="3 3" className="ms-reference" />}
          <polyline points={line(1)} />
          <line x1={x(day)} x2={x(day)} y1="0" y2="72" className="ms-reference" />
          <circle cx={x(day)} cy={y(value)} r="3.5" />
        </svg>
        <input
          aria-label={unit + " history"}
          aria-valuetext={when(day) + " · " + format(value) + " " + unit}
          type="range"
          min={0}
          max={series.length - 1}
          value={focus ?? series.length - 1}
          onChange={(e) => setFocus(Number(e.target.value))}
        />
      </div>
      <div>
        <small>{when(series[0][0])}</small>
        <small>{when(series.at(-1)[0])}</small>
      </div>
      {comparison && (
        <small>
          Dashed · {series[focus]?.[4] ?? series.at(-1)[4]}-year mean {format(reference)}
        </small>
      )}
    </div>
  );
}

function ReportHistory({ view, points, explore }) {
  const { id, extra, cursor } = view;
  return (
    <>
      <small>Output · million {unit(id)}</small>
      <div className="mi-table mi-head">
        <span>WASDE</span>
        <span>Revision</span>
        <span>Futures</span>
      </div>
      {extra.reports.map((r) => {
        const [season, prior, now] = r.values[id];
        const index = points.findIndex(([d]) => d === r.day);
        const matched = index > 0 && dayNumber(r.day) - dayNumber(points[index - 1][0]) <= 7;
        return (
          <div key={r.day} className="ms-report">
            <button
              className="mk-row mi-table"
              disabled={index < 0}
              aria-pressed={cursor === r.day}
              onClick={() => explore({ date: r.day, range: "1Y" })}
            >
              <span>
                {dateLabel(r.day, false)}
                <small>{season}</small>
              </span>
              <span>
                {plus(now - prior, 2)}
                <small>{format(now)}</small>
              </span>
              <span>{matched ? relative(points[index][1], points[index - 1][1]) : "—"}</span>
            </button>
            {(cursor === r.day || index < 0) && (
              <Source href={r.url}>
                {when(r.day)} · {prior} → {now}
              </Source>
            )}
          </div>
        );
      })}
    </>
  );
}

function Origins({ view, change }) {
  const { origins, exporters } = view.extra;
  return (
    <>
      <small>Share of import value from</small>
      <div role="group" aria-label="Exporters" className="ms-origins">
        {exporters.map((k) => {
          const active = origins.includes(k);
          return (
            <button
              key={k}
              title={areas[k].name}
              aria-label={areas[k].name}
              aria-pressed={active}
              disabled={active && origins.length === 1}
              onClick={() =>
                change({
                  origins: (active ? origins.filter((c) => c !== k) : [...origins, k]).join(","),
                  point: view.node?.key,
                })
              }
            >
              <CountryFlag code={k} />
              {k}
            </button>
          );
        })}
      </div>
    </>
  );
}

function Sample({ p, view, explore }) {
  const f = p.forecast;
  return (
    <>
      {p.day && (
        <>
          <Trend series={p.series} unit="NDVI" comparison />
          <Stat label="Good pixels">{p.pixels}</Stat>
          <small>
            Dates mark the start of each composite. Median in a roughly 4 km window. At least 25% good pixels
            and two matching years required.
          </small>
        </>
      )}
      {f && (
        <>
          <h3>7-day forecast</h3>
          <Stat label="Precipitation">{format(f.precipitation_sum.reduce((a, b) => a + b, 0))} mm</Stat>
          <Stat label="Highest daily temperature">{Math.max(...f.temperature_2m_max)}°C</Stat>
          <Source href="https://open-meteo.com/en/docs">
            Open-Meteo · {dateLabel(f.time[0], false)} – {when(f.time.at(-1))}
          </Source>
        </>
      )}
      <button className="mk-row" onClick={() => explore(lensPatch("conditions", null, p.key))}>
        Rain, drought & fires <ChevronRight size={15} />
      </button>
      {p.code === "USA" && <Rating extra={view.extra} />}
    </>
  );
}
function Rating({ extra }) {
  if (!extra.rating) return null;
  const [d, p, url] = extra.rating;
  return (
    <section className="ms-rating">
      <Stat label={"US " + extra.crop.toLowerCase()}>{p}% good or excellent</Stat>
      <Source href={url}>USDA crop progress · {when(d)}</Source>
    </section>
  );
}

function RetailComparison({ p, points, explore }) {
  const monthMedian = (month) => {
    const sample = points.filter(([d]) => d.slice(0, 7) === month);
    if (sample.length < 10 || points.at(-1)[0].slice(0, 7) <= month) return null;
    const middle = Math.floor(sample.length / 2);
    const sorted = sample.map(([, v]) => v).sort((a, b) => a - b);
    return {
      price: (sorted[middle] + sorted[Math.floor((sample.length - 1) / 2)]) / 2,
      last: sample.at(-1)[0],
    };
  };
  const first = monthMedian(p.start),
    last = monthMedian(p.day);
  if (!first || !last) return null;
  return (
    <>
      <button className="mk-row mi-entry" onClick={() => explore({ date: last.last, range: "All" })}>
        <span>
          Futures · same months<small>Median daily close</small>
        </span>
        <strong>{relative(last.price, first.price)}</strong>
        <ChevronRight size={15} />
      </button>
      <small>Local products, currencies and delivery terms differ.</small>
    </>
  );
}

function Detail({ view, p, change, explore, open, points }) {
  const { lens, extra } = view;
  const prev = p.series?.at(-2);
  switch (lens) {
    case "exposure":
      return (
        <>
          {p.parts.map(({ origin, share }) => (
            <button
              key={origin}
              className="mk-row mi-entry"
              disabled={share == null}
              onClick={() => explore({ ...lensPatch("trade", origin), buyer: p.key })}
            >
              <LocationName code={origin} />
              <strong>{share == null ? "No report" : format(share) + "%"}</strong>
              {share != null && <ChevronRight size={15} />}
            </button>
          ))}
          <small>Lines connect trading partners schematically.</small>
        </>
      );
    case "greenness":
      return <Sample p={p} view={view} explore={explore} />;
    case "cash":
      return (
        <>
          <Stat label="Average bid">{format(p.price)} ¢/bu</Stat>
          <Stat label={"CBOT · " + p.contract}>{format(p.settle)} ¢/bu</Stat>
          <Stat label="Reported basis">{p.reported}</Stat>
        </>
      );
    case "shipments":
      return (
        <>
          <Trend key={p.destination || "total"} series={p.series} unit="t/week" />
          <h3>Destinations · 4 weeks</h3>
          {view.destination && <small>Schematic connection. Actual route unknown.</small>}
          {p.partners.map(([k, v]) => {
            const code = destinationCode(k);
            return areas[code] ? (
              <button
                className="mk-row mi-entry"
                key={k}
                aria-pressed={view.destination === code}
                onClick={() => explore({ buyer: view.destination === code ? null : code })}
              >
                <LocationName code={code} />
                <strong>{format(v)} t</strong>
              </button>
            ) : (
              <Stat key={k} label={k}>
                {format(v)} t
              </Stat>
            );
          })}
          {!p.partners.length && <small>No inspections reported this period.</small>}
        </>
      );
    case "maritime":
      return (
        <>
          <Stat label={extra.types[extra.type] + " · 14 days"}>{format(p.value)}</Stat>
          <Stat label="Earlier 14-day average">{format(p.mean)}</Stat>
          <Trend series={p.series} unit="transits/week" />
        </>
      );
    case "hazards":
      return (
        <>
          <Stat label="Alert level">{p.level}</Stat>
          <Stat label="From">{when(p.start)}</Stat>
          <Stat label="To">{when(p.end)}</Stat>
          <small>Outline simplified for display. The count uses the original published footprint.</small>
        </>
      );
    case "retail":
      return (
        <>
          <select
            aria-label="Local product"
            value={p.product + " " + p.unit}
            onChange={(e) => change({ item: e.target.value })}
          >
            {p.items.map((r) => (
              <option key={r.product + r.unit} value={r.product + " " + r.unit}>
                {r.product} · {r.unit}
              </option>
            ))}
          </select>
          <Trend key={p.product + p.unit} series={p.series} unit={p.currency + "/" + p.unit} />
          <Stat label={p.start}>
            {format(p.base)} {p.currency}/{p.unit}
          </Stat>
          <Stat label={p.day}>
            {format(p.value)} {p.currency}/{p.unit}
          </Stat>
          <Stat label="Matched markets">{p.count}</Stat>
          <RetailComparison {...{ p, points, explore }} />
        </>
      );
    default:
      return (
        <>
          <Trend series={p.series} unit={p.unit} />
          {prev && <Stat label={"Since " + when(prev[0])}>{relative(p.value, prev[1])}</Stat>}
          {lens === "storage" && (
            <>
              <Stat label="5-year average">
                {format(p.mean)} {p.unit}
              </Stat>
              <Stat label="Seasonal range">
                {format(p.low)} – {format(p.high)}
              </Stat>
              <Stat label="vs average">{relative(p.value, p.mean)}</Stat>
            </>
          )}
          {lens === "mills_now" && <Stat label="Cane crushed">{format(p.cane)} t</Stat>}
          {p.name === "Escondida" && (
            <button className="mk-row" onClick={() => open(escondida)}>
              Replay 2024 strike <ChevronRight size={15} />
            </button>
          )}
        </>
      );
  }
}

function caption(lens, p) {
  if (lens === "retail") return p.product + " · " + p.start + " → " + p.day;
  if (lens === "greenness") return areas[p.code].name + (p.day ? " · " + when(p.day) : "");
  if (lens === "cash") return "CBOT · " + p.contract;
  if (lens === "exposure") return "";
  if (lens === "maritime") return format(p.value) + " transits";
  if (lens === "hazards") return p.level + " · " + when(p.day);
  return when(p.day);
}

export function MeasurePanel({ view, points, change, explore, highlight, onHighlight, open, locate }) {
  const { lens, node, extra, nodes, sources, pending } = view;
  const [expanded, setExpanded] = useState(false);
  const current = node || (nodes.length === 1 && lens === "storage" ? nodes[0] : null);
  const date = current?.day;
  const price = date?.length === 10 && priceOn(points, date);
  const status = sources[lens === "exposure" ? "trade" : lens];
  const shared = ["cash", "maritime", "shipments"].includes(lens);
  const noData =
    pending && extra.missing
      ? "Checking source…"
      : extra.missing
        ? "Source unavailable."
        : lens === "hazards"
          ? "No overlap in the alerts checked."
          : "No readings for this commodity.";
  return (
    <section className="mi-data ms-panel">
      <button
        className="mk-back"
        onClick={() =>
          change(view.destination ? { buyer: null } : node ? { point: null } : lensPatch("production"))
        }
      >
        <ArrowLeft size={14} />
        {view.destination ? "All destinations" : node ? extra.title : "Overview"}
      </button>
      <h2>
        {current?.name || extra.title}
        {view.destination && " → " + areas[view.destination].name}
      </h2>
      {current ? (
        <div className="ms-number">
          <strong>{current.label}</strong>
          <small>
            {lens === "shipments" ? "4 weeks to " : ""}
            {when(date)}
          </small>
        </div>
      ) : (
        <small>
          {extra.hint}
          {shared && nodes[0] ? " · " + when(nodes[0].day) : ""}
        </small>
      )}

      {lens === "exposure" && <Origins view={view} change={change} />}
      {extra.types && (
        <Choice
          choices={Object.entries(extra.types)}
          selected={extra.type}
          label="Traffic"
          onSelect={(traffic) => change({ traffic })}
        />
      )}
      {current ? (
        <>
          <Detail view={view} points={points} p={current} {...{ change, explore, open }} />
          {price && (
            <button className="mk-row mi-entry" onClick={() => explore({ date: price[0], range: "All" })}>
              View futures · {when(price[0])}
              <ChevronRight size={16} />
            </button>
          )}
          {current.code && areas[current.code] && (
            <button className="mk-row mi-entry" onClick={() => locate(current.code)}>
              <LocationName code={current.code} />
              <ChevronRight size={16} />
            </button>
          )}
        </>
      ) : extra.reports?.length ? (
        <ReportHistory {...{ view, points, explore }} />
      ) : nodes.length ? (
        <>
          {lens === "greenness" && <Rating extra={extra} />}
          {nodes.slice(0, expanded ? nodes.length : 12).map((p) => (
            <button
              key={p.key}
              className="mk-row mi-entry"
              data-linked={highlight === p.key}
              onPointerEnter={() => onHighlight(p.key)}
              onPointerLeave={() => onHighlight(null)}
              onFocus={() => onHighlight(p.key)}
              onBlur={() => onHighlight(null)}
              onClick={() => explore({ point: p.key })}
            >
              <span>
                {["retail", "exposure", "crude"].includes(lens) ? <LocationName code={p.code} /> : p.name}
                {caption(lens, p) && <small>{caption(lens, p)}</small>}
              </span>
              <strong>{p.label}</strong>
              <ChevronRight size={15} />
            </button>
          ))}
          {nodes.length > 12 && (
            <button className="mk-back" onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show fewer" : "View all " + nodes.length}
            </button>
          )}
        </>
      ) : (
        <p>{noData}</p>
      )}
      <p>{extra.description}</p>
      {status && health(status) && (
        <small role="status">
          {status.failed ? "Refresh failed" : "Check overdue"}
          {status.success ? " · last checked " + when(status.success.slice(0, 10)) : ""}
        </small>
      )}
      {(current?.url || extra.href) && <Source href={current?.url || extra.href}>{extra.source}</Source>}
    </section>
  );
}
