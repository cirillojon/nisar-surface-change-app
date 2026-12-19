import { useState } from "react";
import { annualSeries, priorReading } from "./deskModel.js";
import { markets, dateLabel } from "./model.js";
import { ClosingRange } from "./MarketSummary.jsx";
import { compareRows, crossMarketFunds } from "./research.js";
import { assets, fmt, instruments, macro, pct, signed, themes, titleOf } from "./deskModel.js";
import {
  Change,
  Day,
  Line,
  Links,
  Missing,
  Reference,
  Row,
  Stat,
  Tabs,
  Trace,
  Search,
} from "./DeskWidgets.jsx";
import { useDesk } from "./useDesk.js";

const yahoo = (symbol) => "https://finance.yahoo.com/quote/" + encodeURIComponent(symbol) + "/";
export function CurveExtras({ view }) {
  const { curve, crush } = view.records.strips?.[view.id] || {};
  const exposure = view.records.positioning?.[view.id];
  return (
    <>
      {" "}
      {exposure?.oi > 0 && (
        <Stat
          label="Open interest"
          note={
            <>
              CFTC · <Day day={exposure.day} />
            </>
          }
        >
          {fmt(exposure.oi, 0)}
          <small>All maturities</small>
        </Stat>
      )}
      {curve?.length > 0 && crush?.length > 0 && (
        <details className="mk-block md-crush" open={view.space === "map"}>
          <summary>Soybean crush spread</summary>
          <Trace
            label={curve[0][0]}
            series={crush}
            unit="$/bu"
            decimals={3}
            detail={([, , bean, meal, oil]) => (
              <>
                <Stat label="Meal · 44 lb">{fmt(meal, 2)} $/ton</Stat>
                <Stat label="Oil · 11 lb">{fmt(oil, 2)} ¢/lb</Stat>
                <Stat label="Beans · 1 bu">{fmt(bean, 2)} ¢/bu</Stat>
              </>
            )}
          />
          <small>
            Meal × 0.022 + oil × 0.11 − beans ÷ 100. Matched month and session, before processing costs.
          </small>
          <Reference url="https://www.cmegroup.com/education/courses/introduction-to-grains-and-oilseeds/understanding-soybean-crush">
            CME convention
          </Reference>
        </details>
      )}
    </>
  );
}
function Curve() {
  const { view, change } = useDesk();
  const { id, records: d } = view;
  const { day, curve } = d.strips?.[id] || {};
  const [a, b] = view.sub.split("_").map((month) => curve?.findIndex((r) => r[0] === month) ?? -1);
  const valid = a >= 0 && b > a;
  const near = valid ? a : 0;
  const far = valid ? b : 1;
  function selectMonth(deferred, value) {
    const pair = deferred ? [near, value] : [value, far];
    change({ maturity: null, sub: pair.map((index) => curve[index][0]).join("_") }, true);
  }

  const first = curve?.[near] || curve?.[0],
    last = curve?.[far] || curve?.at(-1);
  const unit = markets[id][2];
  return (
    <>
      {view.space !== "research" && <h2>{markets[id][1]}</h2>}
      {curve?.length >= 2 ? (
        <>
          {view.space !== "research" && (
            <>
              <Trace
                key={near + "-" + far}
                initial={near}
                second={far}
                selectedDay={view.params.get("maturity")}
                onInspect={(maturity) => change({ maturity }, true)}
                label="Delivery months"
                series={curve.map(([m, , v]) => [m, v])}
                months
                unit={unit}
                decimals={4}
                detail={(_, i) => (
                  <Reference url={yahoo(curve[i][1])}>
                    {curve[i][1]} · <Day day={day} />
                  </Reference>
                )}
              />
              <div className="md-meta">
                <span>Calendar spread</span>
                <strong>
                  {signed(first[2] - last[2], 4)} {unit}
                </strong>
              </div>
              {view.sub && !valid && (
                <small>Saved months unavailable. Showing the first two available contracts.</small>
              )}
              <div className="md-pair">
                {[near, far].map((v, i) => (
                  <select
                    key={i}
                    aria-label={i ? "Deferred month" : "Near month"}
                    value={v}
                    onChange={(e) => selectMonth(i, Number(e.target.value))}
                  >
                    {curve.map(([m], index) => (
                      <option key={m} disabled={i ? index <= near : index >= far} value={index}>
                        {m}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
              <small>
                Blue near · Amber deferred · Near minus deferred · delayed daily prices on <Day day={day} />
                . Selected months can skip contracts.
              </small>
            </>
          )}
          <details className="mk-block">
            <summary>All quoted months</summary>
            {curve.map(([m, s, v]) => (
              <Stat key={s} label={<Reference url={yahoo(s)}>{m}</Reference>}>
                {fmt(v, 4)} {unit}
              </Stat>
            ))}
          </details>
        </>
      ) : (
        <p>Only the continuous benchmark is available for this market.</p>
      )}
      <CurveExtras view={view} />
      <h3>Compare markets</h3>
      <BenchmarkRows />
    </>
  );
}

export function BenchmarkRows() {
  const { view, go } = useDesk();
  return Object.entries(markets).map(([key, [name, , u]]) => {
    const curve = view.records.strips?.[key]?.curve;
    return (
      <Row
        key={key}
        title={name}
        note={curve ? curve[0][0] + " · " + curve.length + " months" : "Continuous"}
        onClick={() => go("curves", key)}
        value={
          curve ? (
            <>
              {fmt(curve[0][2], 4)}
              <small>{u}</small>
            </>
          ) : undefined
        }
      >
        {curve && <Line mini selected={0} series={curve.map(([m, , v]) => [m, v])} />}
      </Row>
    );
  });
}

export function TickerRows({ keys }) {
  const { view, go } = useDesk();
  return keys.map((key) => {
    const s = view.records.securities?.[key] || view.records.macro?.[key] || view.records.volatility?.[key];
    const m = macro[key],
      price = s?.at(-1)?.[1];
    const monthly = annualSeries.has(key);
    const change = pct(price, priorReading(key, s));
    return (
      <Row
        key={key}
        title={m ? m[0] : key}
        note={m ? key : instruments[key]?.[0]}
        onClick={() => go(key)}
        value={
          s ? (
            <>
              {fmt(price, 3)}
              {m?.[1] === "%" ? "%" : ""}
              <small>
                {m && m[1] === "%" ? (
                  <Day day={s.at(-1)[0]} />
                ) : (
                  <>
                    <Change value={change} />
                    {change != null && (monthly ? " YoY" : " · 1 session")}
                  </>
                )}
              </small>
            </>
          ) : undefined
        }
      >
        {s && <Line series={s} mini />}
      </Row>
    );
  });
}

function Securities() {
  const { view } = useDesk();
  const keys = Object.keys(instruments).filter(
    (k) =>
      !!instruments[k][2] === (view.focus === "etfs") &&
      (k + " " + instruments[k][0]).toLowerCase().includes(view.q.toLowerCase()),
  );
  return (
    <>
      <Search placeholder="Company or ticker" />
      <small>USD · delayed daily prices · change vs prior session</small>
      {keys.length ? <TickerRows keys={keys} /> : <p>No matching ticker.</p>}
    </>
  );
}

export function FilingMove({ move }) {
  if (!move) return null;
  const [base, one, five] = move;
  return (
    <div className="md-meta">
      <span>
        1 session <Change value={pct(one[1], base[1])} />
      </span>
      {five && (
        <span>
          5 sessions <Change value={pct(five[1], base[1])} />
        </span>
      )}
    </div>
  );
}
function Filings({ ticker }) {
  const { view } = useDesk();
  const issuer = view.records.filings?.[ticker];
  if (!issuer) return null;
  return (
    <>
      <h3>Company disclosures</h3>
      <small>
        SEC filing date · change from the previous close through sessions 1 and 5. Releases can follow the
        close.
      </small>
      {issuer.reports.map((r, i) => (
        <details className="md-filing" key={r.accession} open={i === 0}>
          <summary>
            {r.form} · <Day day={r.date} />
          </summary>
          <small>Accepted {r.accepted.slice(0, 16).replace("T", " ")} UTC</small>
          {r.report && (
            <small>
              Report date · <Day day={r.report} />
            </small>
          )}
          <FilingMove move={r.move} />
          <Reference
            url={
              "https://www.sec.gov/Archives/edgar/data/" +
              issuer.cik +
              "/" +
              r.accession.replaceAll("-", "") +
              "/" +
              r.accession +
              "-index.htm"
            }
          >
            Original filing
          </Reference>
        </details>
      ))}
    </>
  );
}
const fundPeriods = { 5: "1W", 21: "1M", 63: "3M" };

function FundContext({ series, length }) {
  const { view, change } = useDesk();
  const { focus, params, records } = view;
  const samples = series?.slice(-Number(length));
  if (!samples || samples.length < 2) return null;
  const first = samples[0][0],
    last = samples.at(-1)[0];
  const selected = params.get("vs");
  const peers = crossMarketFunds.filter((key) => key !== focus);
  if (instruments[selected]?.[2] && selected !== focus && !peers.includes(selected)) peers.push(selected);
  const matches = peers
    .map((key) => ({ key, rows: compareRows(samples, records.securities?.[key] || []) }))
    // Skip shorter histories so every displayed return has identical endpoints.
    .filter(({ rows }) => rows[0]?.[0] === first && rows.at(-1)[0] === last);
  return (
    <>
      <ClosingRange
        points={samples}
        period={fundPeriods[length]}
        label={focus + " closing prices in USD"}
      />
      {matches.length > 0 && (
        <section className="md-funds">
          <h3>Compare with {focus}</h3>
          <small>
            Price change · {dateLabel(first, first.slice(0, 4) !== last.slice(0, 4))} – {dateLabel(last)}
          </small>
          {matches.map(({ key, rows }) => (
            <Row
              key={key}
              title={
                <>
                  {selected === key && <i aria-hidden="true" className="fs-key" />}
                  {key}
                </>
              }
              note={instruments[key][0]}
              active={selected === key}
              value={<Change value={rows.at(-1)[2]} />}
              onClick={() =>
                change(
                  {
                    space: "research",
                    studyMode: "price",
                    vs: selected === key ? null : key,
                    date: view.cursor,
                    sub: length,
                  },
                  true,
                )
              }
            >
              <Line mini series={rows.map(([day, , change]) => [day, change])} />
            </Row>
          ))}
        </section>
      )}
    </>
  );
}

function FundComparison({ rows, ticker, peer, period, day, inspect }) {
  const [hover, preview] = useState(null);
  const pinned = rows.findIndex((row) => row[0] === day);
  const index = hover ?? (pinned >= 0 ? pinned : rows.length - 1);
  const [stamp, left, right] = rows[index] || rows.at(-1);
  return (
    <section className="md-trace">
      <div className="md-meta">
        <span>{period} return</span>
        <Day day={stamp} />
      </div>
      <div className="mp-returns">
        <span>
          <i aria-hidden="true" className="fs-key" />
          {ticker} <strong>{signed(left, 2)}%</strong>
        </span>
        <span>
          <i aria-hidden="true" className="fs-key" />
          {peer} <strong>{signed(right, 2)}%</strong>
        </span>
      </div>
      <Line
        comparison
        series={rows}
        label={ticker + " and " + peer + " returns (%)"}
        onSelect={(i) => {
          preview(null);
          inspect(rows[i][0]);
        }}
        onPreview={preview}
        selected={index}
      />
      <div className="md-meta">
        <span>
          <Day day={rows[0][0]} />
        </span>
        {pinned >= 0 && pinned < rows.length - 1 ? (
          <button onClick={() => inspect(null)}>Latest</button>
        ) : (
          <Day day={rows.at(-1)[0]} />
        )}
      </div>
    </section>
  );
}

function Security() {
  const { view, go, change } = useDesk();
  const key = view.focus;
  const [name, , fund] = instruments[key];
  const series = view.records.securities?.[key];
  const length = ["5", "21", "63"].includes(view.sub) ? view.sub : "21";
  const peer = view.params.get("vs");
  const sample = series?.slice(-Number(length));
  const pair =
    fund && sample && instruments[peer]?.[2] && key !== peer
      ? compareRows(sample, view.records.securities?.[peer] || [])
      : [];
  const inspect = (date) => change({ date }, true);
  const sites = Object.keys(assets).filter((k) => assets[k].companies[key]);
  const related = Object.keys(themes).filter((k) => themes[k][3].includes(key));
  return (
    <>
      {view.space === "map" && (
        <>
          <small>
            {fund ? "Exchange-traded fund" : "Listed company"} · {key}
          </small>
          <h2>{name}</h2>
          <div className="md-series">
            {pair.length > 1 ? (
              <FundComparison
                key={length + peer}
                rows={pair}
                ticker={key}
                peer={peer}
                period={fundPeriods[length]}
                day={view.cursor}
                inspect={inspect}
              />
            ) : (
              <Trace
                key={length}
                series={sample}
                selectedDay={view.cursor}
                onInspect={inspect}
                unit="USD"
                label={key + " · " + fundPeriods[length]}
                change={pct(sample?.at(-1)?.[1], sample?.[0]?.[1])}
              />
            )}
            <Tabs options={fundPeriods} value={length} set={(sub) => change({ sub, date: null }, true)} />
          </div>
          <Reference url={yahoo(key)}>Yahoo Finance · delayed</Reference>
        </>
      )}
      {view.space === "research" && <h2>{fund ? "Fund comparison" : "Company context"}</h2>}
      {fund && <FundContext {...{ series, length }} />}
      {sites.map((k) => (
        <Row key={k} title={assets[k].name} note={assets[k].companies[key]} onClick={() => go(k)} />
      ))}
      {["BRK-B", "CVX", "OXY"].includes(key) && (
        <Row title="Berkshire holdings" note="13F · quarterly" onClick={() => go("stake")} />
      )}
      {related.length > 0 && (
        <>
          <h3>Related themes</h3>
          <Links keys={related} />
          <small>Theme membership is editorial.</small>
        </>
      )}
      {!fund && view.space === "map" && <Filings ticker={key} />}
    </>
  );
}
function Holdings() {
  const { view } = useDesk();
  const rows = view.records.holdings;
  if (!rows?.length) return <Missing />;
  return (
    <>
      <h2>Berkshire Hathaway</h2>
      <small>
        Energy holdings · selected common shares in original 13F reports. Positions can change before
        disclosure.
      </small>
      {["CVX", "OXY"].map((ticker) => (
        <div key={ticker}>
          <h3>{titleOf(ticker, view.model)}</h3>
          {rows
            .slice()
            .reverse()
            .map((r, i, all) => {
              const v = r.shares[ticker];
              return (
                <Stat
                  key={r.day}
                  label={<Day day={r.day} />}
                  note={
                    <Reference
                      url={
                        "https://www.sec.gov/Archives/edgar/data/1067983/" +
                        r.accession.replaceAll("-", "") +
                        "/" +
                        r.accession +
                        "-index.htm"
                      }
                    >
                      Filed {r.filed}
                    </Reference>
                  }
                >
                  {fmt(v, 0)}
                  <small>
                    <Change value={pct(v, all[i + 1]?.shares[ticker])} />
                  </small>
                </Stat>
              );
            })}
        </div>
      ))}
      <Reference source="holdings" />
      <TickerRows keys={["BRK-B", "OXY", "CVX"]} />
    </>
  );
}
function Indicator() {
  const { view } = useDesk();
  const key = view.focus;
  const [label, unit] = macro[key];
  const d = view.records;
  const v = d.volatility?.[key],
    s = v || d.macro?.[key];
  const monthly = annualSeries.has(key);

  return (
    <>
      {view.space === "map" && (
        <>
          <h2>{label}</h2>
          <Trace
            label={key}
            series={s}
            unit={unit}
            decimals={3}
            detail={([, value], i) => {
              const prior = priorReading(key, s, i);
              return (
                <Stat label={monthly ? "Year over year" : "Since prior observation"}>
                  {prior == null ? (
                    "—"
                  ) : unit === "%" ? (
                    signed((value - prior) * 100) + " bp"
                  ) : (
                    <Change value={pct(value, prior)} />
                  )}
                </Stat>
              );
            }}
          />
        </>
      )}
      {view.space === "research" && s?.length > 1 && (
        <>
          <h2>Indicator details</h2>
          <Stat label={monthly ? "Year over year" : "Since prior observation"}>
            {priorReading(key, s) == null ? (
              "—"
            ) : unit === "%" ? (
              signed(100 * (s.at(-1)[1] - priorReading(key, s))) + " bp"
            ) : (
              <Change value={pct(s.at(-1)[1], priorReading(key, s))} />
            )}
          </Stat>
          <small>
            Through <Day day={s.at(-1)[0]} />
          </small>
        </>
      )}
      {v ? (
        <>
          <p>
            Options-implied volatility for{" "}
            {key === "OVX" ? "the US Oil Fund" : key === "GVZ" ? "SPDR Gold Shares" : "the S&P 500"}. This
            series is separate from individual commodity contracts.
          </p>
          <Reference source="volatility" />
        </>
      ) : (
        <>
          <small>
            {monthly
              ? "Monthly · seasonally adjusted. Date marks the reference month. "
              : "Daily observations. "}
            Latest published vintage can include revisions.
          </small>
          <Reference url={"https://fred.stlouisfed.org/series/" + key}>FRED</Reference> ·{" "}
          <Reference url={"https://alfred.stlouisfed.org/series?seid=" + key}>ALFRED vintages</Reference>
        </>
      )}
      <h3>Other indicators</h3>
      <TickerRows keys={Object.keys(macro).filter((k) => k !== key)} />
    </>
  );
}
export default function DeskFinance() {
  const { view, go } = useDesk();
  const { focus, id } = view;
  if (focus === "curves") return <Curve key={id} />;
  if (focus === "stake") return <Holdings />;
  if (focus === "companies" || focus === "etfs") return <Securities />;
  if (Object.hasOwn(instruments, focus)) return <Security key={focus} />;
  if (Object.hasOwn(macro, focus)) return <Indicator />;
  if (focus === "economy")
    return (
      <>
        <h2>Macro & volatility</h2>
        <TickerRows keys={Object.keys(macro)} />
      </>
    );
  const strip = view.records.strips?.[id];
  return (
    <>
      {!view.home && (
        <>
          <button className="md-feature" onClick={() => go("curves")}>
            <div className="md-meta">
              <span>{markets[id][0]}</span>
              <span>{strip ? "Futures curve" : "Benchmark"} →</span>
            </div>
            {strip ? (
              <>
                <div className="md-num">
                  <strong>{fmt(strip.curve[0][2], 4)}</strong>
                  <small>
                    {markets[id][2]} · {strip.curve[0][0]}
                  </small>
                </div>
                <Line selected={0} series={strip.curve.map(([m, , v]) => [m, v])} area />
                <div className="md-meta">
                  <span>{strip.curve[0][0]}</span>
                  <span>{strip.curve.at(-1)[0]}</span>
                </div>
                <small>
                  <Day day={strip.day} /> · by delivery month
                </small>
              </>
            ) : (
              <small>Compare available futures curves</small>
            )}
          </button>
        </>
      )}
      <Links keys={["companies", "etfs", "economy", "stake", "chain"]} />
      <h3>Cross-market view</h3>
      <TickerRows keys={[...crossMarketFunds, "DGS10", "OVX", "VIX"]} />
      <small>Funds in USD · change since prior session. Quotes may be delayed.</small>
      <details className="mk-block">
        <summary>Commodity benchmarks</summary>
        <BenchmarkRows />
      </details>
    </>
  );
}
