import { useContext, useState } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { markets, dateLabel } from "./model.js";
import { fmt, instruments, macro, pct, signed } from "./deskModel.js";
import { lensPatch } from "./intelligence.js";
import { priceWindow, route, seriesFor } from "./research.js";
import { useBenchmark } from "./useMarketFeeds.js";
import { PanelContext } from "./useDesk.js";
import { Change, Line, Tabs } from "./DeskWidgets.jsx";

const ranges = { "1M": "1M", "1Y": "1Y", All: "All" };
const periods = { 5: "1W", 21: "1M", 63: "3M" };
const indicators = ["VIX", "OVX", "GVZ", "DGS2", "DGS10"];
const tickers = Object.keys(instruments);

// A quick look alongside a story or the cross-market chart. Only the arrow opens a study.
export default function MarketPeek({ view, change, initial, parent }) {
  const { detailsOpen, active } = useContext(PanelContext);
  const [selection, choose] = useState(null);
  const key = selection || initial;
  const commodity = Object.hasOwn(markets, key);
  const query = useBenchmark(key, commodity && detailsOpen && active);
  const series = commodity ? query.data?.points : seriesFor(key, view.records);
  const label = commodity ? markets[key][1] : macro[key]?.[0] || instruments[key][0];
  const unit = commodity ? markets[key][2] : macro[key]?.[1] || "USD";
  const [period, setPeriod] = useState("");
  const options = commodity ? ranges : periods;
  const length = options[period] ? period : commodity ? "1M" : "21";
  const rows = series && (commodity ? priceWindow(series, length) : series.slice(-Number(length)));
  const [picked, pick] = useState(null);
  const [hover, setHover] = useState(null);
  const fixed = rows?.findIndex((r) => r[0] === picked);
  const index = hover ?? (fixed >= 0 ? fixed : (rows?.length || 0) - 1);
  const [day, price] = rows?.[index] || [];
  const base = rows?.[0]?.[1];
  function reset() {
    pick(null);
    setHover(null);
  }
  function study() {
    const patch = commodity
      ? { ...lensPatch(null), commodity: key, range: length, space: "research" }
      : { ...route(key, view), sub: length };
    change({ ...patch, studyMode: "price", date: fixed >= 0 ? picked : null }, false, parent);
  }
  const source = commodity
    ? query.data?.cached
      ? "Saved quote"
      : "Futures · may be delayed"
    : macro[key]
      ? unit === "%"
        ? "FRED"
        : "Cboe"
      : "Yahoo Finance · USD closes";
  return (
    <section className="md-series mp-peek" aria-label="Sidebar chart">
      <div className="md-trace">
        <div className="mp-top">
          <label className="md-switch">
            <span>{commodity ? label : macro[key] ? label : key + " · " + label}</span>
            <ChevronDown size={14} strokeWidth={1.6} aria-hidden="true" />
            <select
              aria-label="Sidebar market"
              value={key}
              onChange={(e) => {
                reset();
                choose(e.target.value);
                setPeriod("");
              }}
            >
              <optgroup label="Macro">
                {indicators.map((k) => (
                  <option key={k} value={k}>
                    {macro[k][0]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Futures">
                {Object.keys(markets).map((k) => (
                  <option key={k} value={k}>
                    {markets[k][0]}
                  </option>
                ))}
              </optgroup>
              {["Funds", "Companies"].map((group, i) => (
                <optgroup key={group} label={group}>
                  {tickers
                    .filter((k) => Boolean(instruments[k][2]) === (i === 0))
                    .map((k) => (
                      <option key={k} value={k}>
                        {instruments[k][0]}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={study}
            aria-label={"Open " + label + " in Research"}
            title="Open in Research"
          >
            <ArrowUpRight size={16} />
          </button>
        </div>
        <div className="md-num" title={source}>
          <strong>{fmt(price, commodity ? 4 : 2)}</strong>
          <span>{unit}</span>
          {price != null &&
            (unit === "%" ? (
              <span className="md-change">{signed((price - base) * 100)} bp</span>
            ) : (
              <Change value={pct(price, base)} />
            ))}
        </div>
        <div className="mp-history">
          {rows?.length >= 2 ? (
            <Line
              key={key + length}
              series={rows}
              label={label}
              area
              inspectLabel="Inspect sidebar price"
              selected={index}
              onSelect={(i) => {
                setHover(null);
                pick(rows[i][0]);
              }}
              onPreview={setHover}
            />
          ) : (
            <small role="status">
              {commodity && query.isFetching ? "Loading…" : "History unavailable"}
            </small>
          )}
        </div>
        <div className="mp-dates">
          <span>{base != null && dateLabel(rows[0][0], false)}</span>
          {fixed >= 0 && <button onClick={reset}>Latest</button>}
          <span>{day && dateLabel(day)}</span>
        </div>
      </div>
      <Tabs
        options={options}
        value={length}
        set={(k) => {
          reset();
          setPeriod(k);
        }}
      />
    </section>
  );
}
