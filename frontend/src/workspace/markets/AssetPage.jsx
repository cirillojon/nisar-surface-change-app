import { NavigationStrip } from "./MobileControls.jsx";
import { useState } from "react";
import { areas, amount, events } from "./model.js";
import boundaries from "./boundaries.json";
import { assets, pct, fmt, instruments, macro } from "./deskModel.js";
import { Change, Day, Line, Reference, Row } from "./DeskWidgets.jsx";
import { CountryFlag } from "./MarketSummary.jsx";
import {
  catalog,
  groups,
  geography,
  underlying,
  originPatch,
  observationPeriod,
  periodEnd,
  periodDate,
  observations,
  pathsFor,
  profilePatch,
  quote,
  related,
  universe,
} from "./coverage.js";
import { compareRows, contractRoute, matching, researchHome, route } from "./research.js";
import { lensPatch } from "./intelligence.js";
import { useBenchmark } from "./useMarketFeeds.js";
import MarketSelect from "./MarketSelect.jsx";
import ResearchChart from "./ResearchChart.jsx";
import StudyPanel from "./StudyPanel.jsx";
import "./asset-page.css";

const short = (a) => (["companies", "funds"].includes(a.group) ? a.key : a.name);
const jump = (change, key, sub) => change(profilePatch(key, sub), false, "research");
const filingUrl = (a, id) =>
  "https://www.sec.gov/Archives/edgar/data/" +
  a.cik +
  "/" +
  id.replaceAll("-", "") +
  "/" +
  id +
  "-index.html";
const investor = {
  NSRGY: "https://www.nestle.com/investors",
  SIEGY: "https://www.siemens.com/global/en/company/investor-relations.html",
};
const compactMoney = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const money = (n) => (n == null ? "—" : compactMoney.format(n));
const risk = {
  "Corn & biofuels":
    "Rainfall, harvest pace and fuel demand affect how much corn is available for processors.",
  "Animal feed": "Higher feed costs can pressure livestock margins before meat prices adjust.",
  "Oilseed crushing":
    "Processors buy seed and sell oil and meal. Changes in both outputs matter for margins.",
  "Crop nutrients": "Gas costs affect nitrogen production. Planting decisions influence fertilizer demand.",
  "Refining & fuels": "Refiner margins depend on product prices relative to crude input costs.",
  "Gas exports": "Terminal outages, transport and regional price differences can redirect LNG cargoes.",
  "Steel & construction": "Ore and energy costs interact with construction demand and steel inventories.",
  "Nuclear power": "Fuel contracts, outages and permitting can delay changes in power supply.",
  "Battery materials": "Battery chemistry changes the mix of metals required per vehicle.",
  "Precious metals": "Ore grade, energy costs and hedges can separate miner returns from metal prices.",
  "Vehicle components": "Emissions standards and the shift to electric vehicles change catalyst demand.",
  Electronics: "Fabrication capacity, power availability and export rules can constrain chip supply.",
  "Grid expansion": "Transformer lead times and grid approvals can delay data center connections.",
  "Aerospace & defense": "Long procurement cycles can delay the impact of changes in alloy costs.",
  "Food & beverages":
    "Crop losses, hedges and retail pricing determine when ingredient costs reach consumers.",
  "Housing & timber": "Borrowing costs can change construction demand before timber orders adjust.",
  "Freight costs": "Fuel surcharges, route closures and cargo mix change the cost of moving goods.",
};
function attribution(a, d) {
  const physical = d.benchmarks?.[a.key];
  if (physical) return [physical.source, physical.url, physical.period];
  if (a.group === "macro")
    return a.label === "FRED"
      ? ["FRED", "https://fred.stlouisfed.org/series/" + a.key, "Published observations"]
      : ["Cboe", "https://www.cboe.com/tradable_products/vix/vix_historical_data/", "Daily"];
  if (a.core)
    return [["lithium", "palm"].includes(a.key) ? "Sina Finance" : "Yahoo Finance", null, "Daily benchmark"];
  if (!a.symbol && a.group === "commodities") return ["Benchmark unavailable", null, ""];
  return [
    "Yahoo Finance",
    "https://finance.yahoo.com/quote/" + encodeURIComponent(a.symbol || a.key) + "/history/",
    a.symbol
      ? "Daily futures · contracts roll · latest may be partial"
      : "Daily · USD · latest may be partial",
  ];
}

function Chart({ asset: a, view, rows, compare, change }) {
  const d = view.records;
  const [publisher, url, period] = attribution(a, d);
  const [window, setWindow] = useState(null);
  const candidates = [...new Set([...related(a), catalog.SPY, ...universe])].filter(
    (b) => b !== a && b.group !== "macro" && b.key !== "ethanol",
  );
  const peers = related(a).filter((b) => candidates.includes(b));
  const peer =
    compare &&
    (candidates.find((b) => b.key === view.params.get("vs")) ||
      peers.find((b) => b.group === a.group) ||
      peers[0] ||
      candidates[0]);
  const other = useBenchmark(peer?.key, !!peer?.core);
  const scale = [observationPeriod(a.key, d), peer && observationPeriod(peer.key, d)];
  const cadence = scale.includes("Annual") ? "Annual" : scale.includes("Monthly") ? "Monthly" : scale[0];
  const daily = period.startsWith("Daily") && cadence === "Daily";
  const options =
    cadence === "Annual"
      ? {}
      : cadence === "Monthly"
        ? { "1Y": 12, "3Y": 36, All: Infinity }
        : period === "Weekly"
          ? { "3M": 13, "1Y": 52, All: Infinity }
          : daily
            ? { "1M": 21, "3M": 63, "1Y": 252, All: Infinity }
            : { 12: 12, 36: 36, All: Infinity };
  const range = options[window] ? window : cadence === "Monthly" ? "3Y" : daily ? "3M" : "All";
  const second = peer && (peer.core ? other.data?.points : observations(peer.key, d));
  const grouped = cadence === "Monthly" || cadence === "Annual";
  const periods = (key, items) =>
    periodEnd(grouped && scale[0] !== scale[1] ? d.listings?.[key]?.months || items : items, cadence);
  const matched = peer ? compareRows(periods(a.key, rows), periods(peer.key, second || [])) : rows;
  const visible = matched.slice(-(options[range] || Infinity));
  const source = (
    <>
      {url ? <Reference url={url}>{publisher}</Reference> : publisher} · {period}
      {peer && (
        <>
          {" "}
          / {attribution(peer, d)[0]} · {visible.length} shared{" "}
          {grouped ? (cadence === "Annual" ? "years" : "months") : "dates"} · rebased change
          {grouped && scale[0] !== scale[1] ? " · last observation per period" : ""}
        </>
      )}
      {view.coverageFallback && !a.core ? " · Snapshot" : null}
      {Object.values(view.sources || {}).some((v) => v.retained?.includes(a.key))
        ? " · Last available"
        : null}
    </>
  );
  return (
    <>
      {peer && (
        <div className="fa-compare">
          <span>Compare with</span>
          <MarketSelect
            caption={peer.name}
            aria-label="Compare with"
            value={peer.key}
            onChange={(e) => change({ vs: e.target.value }, true)}
          >
            {["companies", "funds", "commodities"].map((group) => (
              <optgroup key={group} label={groups[group]}>
                {candidates
                  .filter((b) => b.group === group)
                  .map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.key.toUpperCase() === b.key ? b.key + " · " : ""}
                      {b.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </MarketSelect>
        </div>
      )}
      <ResearchChart
        key={(peer?.key || a.key) + range}
        rows={visible}
        pointsChange={["%", "pp"].includes(a.unit)}
        label={grouped ? (day) => periodDate(day, cadence) : undefined}
        unit={peer ? "Δ" : a.unit}
        series={peer ? short(a) : a.label}
        second={peer ? short(peer) : undefined}
        source={source}
        loading={!!peer?.core && other.isPending}
        tools={
          Object.keys(options).length > 0 && (
            <div className="mr-tabs" role="group" aria-label={daily ? "Chart range" : "Observation range"}>
              {Object.keys(options).map((k) => (
                <button key={k} aria-pressed={range === k} onClick={() => setWindow(k)}>
                  {k}
                </button>
              ))}
            </div>
          )
        }
      />
      {peer && visible.length < 2 && (
        <p>Choose another series to compare on common observation dates. No prices are carried forward.</p>
      )}
      {peer && visible.length >= 2 && (
        <div className="fa-pair">
          {[a, peer].map((b, i) => (
            <div key={b.key}>
              <small>{b.name}</small>
              <b>
                {amount(visible.at(-1)[3 + i])} {b.unit}
              </b>{" "}
              <Change value={visible.at(-1)[1 + i]} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function AssetList({ title, items, view, change }) {
  if (!items.length) return null;
  const row = (b) => {
    const q = quote(b, view.records);
    return (
      <button key={b.key} className="mr-item" onClick={() => jump(change, b.key)} data-return={b.key}>
        <span>
          {b.group === "companies" || b.group === "funds" ? b.key + " · " : ""}
          {b.name}
          <small>{b.label}</small>
        </span>
        <span>
          {amount(q.value)} {b.unit}
          <small>
            {q.day && periodDate(q.day, observationPeriod(b.key, view.records))} <Change value={q.move} />
          </small>
        </span>
      </button>
    );
  };
  return (
    <section>
      <h3>{title}</h3>
      {items.slice(0, 5).map(row)}
      {items.length > 5 && (
        <details className="mr-note">
          <summary>More · {items.length - 5}</summary>
          {items.slice(5).map(row)}
        </details>
      )}
    </section>
  );
}

function Pathway({ path, view, asset, change }) {
  return (
    <div className="fa-chain">
      {path.stages.map(({ role, keys }) => (
        <div key={role}>
          <small>{role}</small>
          {keys.map((k) => {
            const a = catalog[k];
            const { move } = quote(a, view.records);
            return (
              <button
                key={k}
                title={a.name}
                aria-current={k === asset.key ? "page" : undefined}
                disabled={k === asset.key}
                onClick={() => jump(change, k)}
                data-return={k}
              >
                <span>{short(a)}</span>
                <Change value={move} />
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Sites({ sites, view, change }) {
  if (!sites.length) return null;
  return (
    <section>
      <h3>Documented operations</h3>
      {sites.map(([key, site]) => (
        <div key={key} className="fa-site">
          <b>
            {site.name} · {site.label}
          </b>
          <p>{site.note}</p>
          <div className="mr-links">
            {Object.entries(site.companies).map(([ticker, role]) => (
              <button key={ticker} onClick={() => jump(change, ticker)}>
                {ticker} · {role}
              </button>
            ))}
            <button onClick={() => change({ ...route(key, view), commodity: site.id, space: null })}>
              Locate →
            </button>
            <Reference url={site.url}>Source</Reference>
          </div>
        </div>
      ))}
    </section>
  );
}

function Exposure(props) {
  const { asset: a, paths, view, change, linked } = props;
  const path = paths.find((p) => p.root === view.params.get("path")) || paths[0];
  return (
    <>
      {path && (
        <>
          <div className="fa-compare">
            <h3>Supply chain</h3>
            <MarketSelect
              aria-label="Supply chain"
              caption={path.name}
              value={path.root}
              onChange={(e) => change({ path: e.target.value }, true)}
            >
              {paths.map((p) => (
                <option value={p.root} key={p.root}>
                  {p.name}
                </option>
              ))}
            </MarketSelect>
          </div>
          <Pathway path={path} {...props} />
          <p>{risk[path.name]}</p>
          <small>
            Industry links · change since prior observation. Companies illustrate each stage. Purchases and
            fund holdings require separate confirmation.
          </small>
        </>
      )}
      <Sites {...props} />
      <div className="fa-split">
        <AssetList
          {...props}
          title={a.group === "companies" ? "Materials & operating context" : "Related commodities"}
          items={linked.filter((b) => b.group === "commodities")}
        />
        <AssetList {...props} title="Companies" items={linked.filter((b) => b.group === "companies")} />
        <AssetList {...props} title="Related funds" items={linked.filter((b) => b.group === "funds")} />
      </div>
    </>
  );
}
const land = Object.entries(boundaries).map(([code, polys]) => [
  code,
  polys
    .flat()
    .map((r) => "M" + r.join(" ") + "Z")
    .join(""),
]);
function Geography(props) {
  const { asset: a, view, change, issuer, sites } = props;
  const keys = [...new Set(a.links.map(underlying))];
  const [selected, select] = useState(keys[0]);
  const [code, setCode] = useState(null);
  const { name, values, year, unit, source, url } = geography(selected, view.records);
  const ranked = Object.entries(values || {})
    .filter(([iso]) => areas[iso])
    .sort((x, y) => y[1] - x[1]);
  const current = code || ranked[0]?.[0];
  const share = (v) => fmt((100 * v) / values.WORLD, 2) + "%";
  const row = ([iso, v]) => (
    <button key={iso} className="mr-item" aria-pressed={current === iso} onClick={() => setCode(iso)}>
      <span>
        <CountryFlag code={iso} /> {areas[iso].name}
      </span>
      <span>{share(v)}</span>
    </button>
  );
  const ports = (view.records.ports || []).filter((p) => p.code === current && p.goods.includes(selected));
  return (
    <>
      <div className="fa-compare">
        <h3>World production · {year}</h3>
        {keys.length > 1 ? (
          <MarketSelect
            aria-label="Production context"
            caption={name}
            value={selected}
            onChange={(e) => {
              select(e.target.value);
              setCode(null);
            }}
          >
            {keys.map((k) => (
              <option key={k} value={k}>
                {geography(k, view.records).name}
              </option>
            ))}
          </MarketSelect>
        ) : (
          <b>{name}</b>
        )}
      </div>
      {a.group !== "commodities" && (
        <p>Production by country for a related material. Company sourcing and fund holdings may differ.</p>
      )}
      {current ? (
        <div className="fa-geo">
          <div className="fa-map">
            <svg viewBox="-180 -85 360 155" aria-label={name + " production by country"} role="img">
              <g transform="scale(1 -1)">
                {land.map(([iso, path]) => (
                  <path
                    key={iso}
                    d={path}
                    fillRule="evenodd"
                    data-output={!!values[iso]}
                    data-selected={iso === current}
                    onClick={values[iso] ? () => setCode(iso) : undefined}
                    style={
                      values[iso]
                        ? { "--share": Math.round(25 + 65 * Math.sqrt(values[iso] / ranked[0][1])) + "%" }
                        : undefined
                    }
                  >
                    <title>
                      {areas[iso]?.name} {values[iso] ? share(values[iso]) : ""}
                    </title>
                  </path>
                ))}
              </g>
            </svg>
            <div className="fa-caption" aria-live="polite">
              <b>
                <CountryFlag code={current} /> {areas[current].name}
              </b>
              <span>
                {fmt(values[current])} {unit} · {share(values[current])}
              </span>
            </div>
          </div>
          <div className="fa-ranks">{ranked.map(row)}</div>
        </div>
      ) : (
        <p>Country breakdown unavailable for this observation.</p>
      )}
      <div className="mr-links">
        <Reference url={url}>
          {source} · {name}
        </Reference>
        {current && (
          <button
            onClick={() =>
              change(originPatch(a.group === "commodities" ? a.key : selected, current), false, "geography")
            }
          >
            Open map →
          </button>
        )}
      </div>
      {issuer?.city && (
        <p>
          SEC business address · {issuer.city}, {issuer.region}
        </p>
      )}
      {!!ports.length && (
        <>
          <h3>Ports · all cargo</h3>
          {ports.map((p) => (
            <button
              className="mr-item"
              key={p.key}
              onClick={() => change({ ...lensPatch("ports", null, p.key), commodity: selected, space: null })}
            >
              {p.name}
              <span>
                {p.calls} calls · <Day day={p.end} />
              </span>
            </button>
          ))}
        </>
      )}
      <Sites {...props} sites={sites} />
    </>
  );
}

function Financials(props) {
  const { asset: a, linked, view, issuer } = props;
  const companies = linked.filter((b) => b.group === "companies");
  const prices = view.records.listings?.[a.key];
  const annual = issuer?.annual?.slice().reverse() || [];
  if (a.group !== "companies")
    return (
      <>
        <h3>Company results</h3>
        <small>Latest annual net income · related industries</small>
        {companies.map((b) => {
          const f = view.records.fundamentals?.[b.key]?.annual?.at(-1);
          return (
            f && (
              <button className="mr-item" key={b.key} onClick={() => jump(props.change, b.key, "financials")}>
                <span>
                  {b.name}
                  <small>{b.label}</small>
                </span>
                <span>
                  {money(f.income)} {f.currency}
                  <small>FY {f.end}</small>
                </span>
              </button>
            )
          );
        })}
      </>
    );
  return (
    <>
      <h3>Annual results</h3>
      {!annual.length ? (
        <p>No comparable annual statements in the current SEC feed.</p>
      ) : (
        <>
          <div className="fa-scroll" role="region" aria-label="Annual financial results">
            <table className="fa-table">
              <thead>
                <tr>
                  {["Fiscal year", "Revenue", "Net income", "Margin", "Diluted EPS", "P/E"].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {annual.map((r) => {
                  const mark = prices?.months?.find(
                    ([day]) => day > r.filed && Date.parse(day) - Date.parse(r.filed) <= 35 * 86400000,
                  );
                  const pe =
                    mark &&
                    r.form === "10-K" &&
                    r.eps > 0 &&
                    r.currency === "USD" &&
                    prices.splits &&
                    !prices.splits.some((day) => day > r.end) &&
                    a.key !== "BRK-B"
                      ? mark[1] / r.eps
                      : null;
                  return (
                    <tr key={r.accession}>
                      <td>
                        <Reference url={filingUrl(a, r.accession)}>{r.end}</Reference>
                        <small>
                          {r.currency} · {r.form}
                        </small>
                      </td>
                      <td data-label="Revenue">{money(r.revenue)}</td>
                      <td data-label="Net income">{money(r.income)}</td>
                      <td data-label="Margin">
                        {r.revenue && r.income != null ? fmt((100 * r.income) / r.revenue) + "%" : "—"}
                      </td>
                      <td data-label="Diluted EPS">{fmt(r.eps, 3)}</td>
                      <td data-label="P/E">
                        {pe ? (
                          <>
                            {fmt(pe)}×<small>{mark[0]}</small>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p>
            SEC annual filings · as reported. P/E uses the first available month-end close after filing and
            positive annual diluted EPS. Omitted for unmatched shares, currencies and subsequent splits.
          </p>
        </>
      )}
      <IssuerLink asset={a} />
    </>
  );
}
function IssuerLink({ asset: a }) {
  if (a.group !== "companies") return null;
  return (
    <Reference url={a.cik ? "https://www.sec.gov/edgar/browse/?CIK=" + a.cik : investor[a.key]}>
      {a.cik ? "All SEC filings" : "Investor relations"}
    </Reference>
  );
}
function Developments({ asset: a, view, issuer, change, rows, linked, brief = false }) {
  const ids = a.links.map(underlying);
  const filings = issuer?.filings || [];
  const news = view.model.news.filter((n) => {
    const title = n.title.toLowerCase();
    return (
      title.includes(a.name.toLowerCase()) ||
      n.tags.some(
        (k) => ids.includes(k) && !(k === "oil" && /(?:palm|soybean|cooking|vegetable) oil/.test(title)),
      )
    );
  });
  const archived = events.filter((e) => e.goods.some((k) => ids.includes(k)));
  const relatedReports = linked
    .filter((b) => b.cik)
    .flatMap((b) => (view.records.fundamentals?.[b.key]?.filings || []).slice(0, 1).map((r) => [b, ...r]))
    .sort((x, y) => y[1].localeCompare(x[1]));
  const n = brief ? 2 : 10;
  if (!filings.length && !news.length && !archived.length && !relatedReports.length)
    return <p>No linked reports in the current window.</p>;
  return (
    <>
      {!!filings.length && (
        <>
          <h3>Filings</h3>
          {filings.slice(0, n).map(([day, form, id]) => {
            const i = rows.findIndex(([d]) => d > day);
            const prior = rows.findLast(([d]) => d < day);
            const move =
              i > 0 && prior && Date.parse(rows[i][0]) - Date.parse(prior[0]) <= 7 * 86400000
                ? pct(rows[i][1], prior[1])
                : null;
            return (
              <a className="mr-item" href={filingUrl(a, id)} target="_blank" rel="noreferrer" key={id}>
                <span>
                  {form} ↗
                  <small>
                    Filed <Day day={day} />
                  </small>
                </span>
                {move != null && (
                  <span>
                    <Change value={move} />
                    <small>
                      {prior[0]} → {rows[i][0]}
                    </small>
                  </span>
                )}
              </a>
            );
          })}
          <small>Last observation before filing to first after · timing alone cannot establish impact.</small>
        </>
      )}
      {!!news.length && (
        <>
          <h3>Related reporting</h3>
          {news.slice(0, n).map((r) => (
            <a className="mr-item" key={r.key} href={r.url} target="_blank" rel="noreferrer">
              <span>
                {r.title}
                <small>
                  {r.publisher} · <Day day={r.at} />
                </small>
              </span>
              ↗
            </a>
          ))}
        </>
      )}
      {!filings.length && !!relatedReports.length && (
        <>
          <h3>Industry filings</h3>
          {relatedReports.slice(0, n).map(([b, day, form, id]) => (
            <a className="mr-item" key={id} href={filingUrl(b, id)} target="_blank" rel="noreferrer">
              <span>
                {b.name} · {form} ↗
              </span>
              <span>
                <Day day={day} />
              </span>
            </a>
          ))}
        </>
      )}
      {!!archived.length && !brief && (
        <>
          <h3>Related disruptions</h3>
          {archived.map((e) => (
            <button
              className="mr-item"
              key={e.id}
              onClick={() =>
                change(
                  {
                    ...lensPatch(null),
                    commodity: e.goods.find((k) => ids.includes(k)),
                    event: e.id,
                    date: e.day,
                    space: "research",
                    studyMode: "price",
                  },
                  false,
                  "events",
                )
              }
            >
              {e.title}
              <span>
                <Day day={e.day} />
              </span>
            </button>
          ))}
        </>
      )}
    </>
  );
}

function CornReadings({ view }) {
  const d = view.records;
  const point = d.conditions?.points.find((p) => p.name === "Ames, Iowa");
  const report = d.cornProgress?.at(-1);
  const sales = d.sales?.corn?.at(-1);
  return (
    <>
      <h3>US corn belt</h3>
      <div className="fa-pair">
        {point && (
          <div>
            <small>Ames · 30-day rain</small>
            <b>{point.rain} mm</b>
            <small>
              Usual {point.usualRain} mm · {d.conditions.end}
            </small>
            <Reference url="https://open-meteo.com/en/docs/historical-weather-api">Open-Meteo</Reference>
          </div>
        )}
        {report && (
          <div>
            <small>Harvest · {report[3]}</small>
            <b>{report[1]}%</b>
            <small>
              {report[2]}% five-year avg · {report[0]}
            </small>
            <Reference url={report[4]}>USDA NASS</Reference>
          </div>
        )}
        {sales && (
          <div>
            <small>Weekly net export sales</small>
            <b>{fmt(sales.net)} t</b>
            <small>{sales.day}</small>
            <Reference url="https://www.fas.usda.gov/programs/export-sales-reporting-program">
              USDA FAS
            </Reference>
          </div>
        )}
      </div>
    </>
  );
}
function ProfilePanel({ asset: a, view, paths, linked, change, available }) {
  const d = view.records;
  const coin = matching(a.key);
  const list = (linked.length ? linked : universe.filter((b) => b !== a && b.group === a.group)).slice(0, 5);
  return (
    <StudyPanel title="Market connections" identity={a.key}>
      {paths.length > 0 && (
        <>
          <h3>Supply chains</h3>
          {paths.slice(0, 3).map((path) => (
            <Row
              key={path.root}
              title={path.name}
              active={
                view.params.get("sub") === "exposure" &&
                path.root === (view.params.get("path") || paths[0].root)
              }
              onClick={() => change({ ...profilePatch(a.key, "exposure"), path: path.root }, true)}
            />
          ))}
        </>
      )}
      <h3>{linked.length ? "Related markets" : groups[a.group]}</h3>
      {list.map((b) => {
        const q = quote(b, d);
        const history = observations(b.key, d);
        return (
          <Row
            key={b.key}
            title={short(b)}
            note={b.key === short(b) ? b.name : b.label}
            value={
              q.value != null ? (
                <>
                  {fmt(q.value, 3)}
                  <small>
                    <Change value={q.move} />
                  </small>
                </>
              ) : null
            }
            onClick={() => jump(change, b.key)}
          >
            {history?.length > 1 && <Line mini series={history.slice(-21)} />}
          </Row>
        );
      })}
      <h3>Research tools</h3>
      {(a.core || instruments[a.key] || macro[a.key]) && (
        <Row
          title="Price study"
          onClick={() =>
            change(a.core ? { ...lensPatch(null), commodity: a.key, studyMode: "price" } : route(a.key, view))
          }
        />
      )}
      {coin && available && (
        <Row title="Perpetual" note={coin} onClick={() => change(contractRoute(coin), false, "research")} />
      )}
      <Row
        title="Market table"
        onClick={() => change({ ...researchHome, studyMode: "table", group: a.group })}
      />
      <Row
        title="Following"
        onClick={() => change({ ...researchHome, studyMode: "following" }, false, "research")}
      />
      <IssuerLink asset={a} />
    </StudyPanel>
  );
}

export default function AssetPage({
  asset: a,
  view,
  change,
  watch,
  query,
  compact,
  SectionIndicator,
  available,
}) {
  const d = view.records;
  const linked = related(a);
  const paths = pathsFor(a);
  const issuer = d.fundamentals?.[a.key];
  const sites = Object.entries(assets).filter(
    ([, site]) =>
      site.companies[a.key] || (a.group === "commodities" && (site.materials || [site.id]).includes(a.key)),
  );
  const rows = a.core ? query.data?.points || [] : observations(a.key, d) || [];
  const tabs = {
    overview: "Overview",
    ...(paths.length || linked.length ? { exposure: "Exposure" } : {}),
    ...(a.links.length ? { geography: "Geography" } : {}),
    ...(a.group === "companies" || linked.some((b) => b.cik) ? { financials: "Financials" } : {}),
    ...(a.links.length ? { events: "Events" } : {}),
    ...(a.group !== "macro" && a.key !== "ethanol" ? { compare: "Compare" } : {}),
  };
  const tab = Object.hasOwn(tabs, view.params.get("sub")) ? view.params.get("sub") : "overview";
  const props = { asset: a, linked, paths, rows, view, change, issuer, sites, available };
  const select = (k) => change({ sub: k, path: null, vs: null }, true);
  const goBack = view.parent?.go || view.backToResearch || (() => change(researchHome));
  return (
    <>
      <ProfilePanel {...props} />
      <div className="mr-row mr-subject">
        <div className="mr-title">
          <small>
            <button className="mr-return" onClick={goBack}>
              ← {view.parent?.label || "All markets"}
            </button>{" "}
            · {a.group === "commodities" ? a.symbol || d.benchmarks?.[a.key]?.period || "Benchmark" : a.key} ·{" "}
            {a.label}
          </small>
          <h2 id="mr-heading" tabIndex={-1}>
            {a.name}
          </h2>
        </div>
        <div className="mr-links">
          <button
            className="mr-follow"
            aria-pressed={watch.saved}
            aria-label={(watch.saved ? "Unfollow " : "Follow ") + a.name}
            onClick={() => watch.toggle()}
          >
            {watch.saved ? "Following" : "+ Follow"}
          </button>
        </div>
      </div>
      <NavigationStrip as="nav" className="mr-sections" aria-label="Asset research">
        {Object.entries(tabs).map(([key, name]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => select(key)}>
            <span>{name}</span>
          </button>
        ))}
        <SectionIndicator {...{ tab, tabs, compact, select }} asset />
      </NavigationStrip>
      <div className="mr-pane fa-page" key={tab}>
        {view.coveragePending || (a.core && query.isPending) ? (
          <p role="status">Loading {a.name}…</p>
        ) : (
          <>
            {(tab === "overview" || tab === "compare") && <Chart {...props} compare={tab === "compare"} />}
            {tab === "overview" && (
              <>
                {a.key === "corn" && <CornReadings view={view} />}
                {paths.length > 0 && (
                  <>
                    <h3>
                      <button
                        data-return="overview-path"
                        onClick={() => change({ sub: "exposure", path: null, vs: null })}
                      >
                        {paths[0].name} →
                      </button>
                    </h3>
                    <Pathway path={paths[0]} {...props} />
                    <small>Industry context · changes vs prior readings</small>
                  </>
                )}
                {tabs.events && <Developments {...props} brief />}
                {!a.links.length && (
                  <AssetList
                    title={groups[a.group]}
                    {...props}
                    items={universe.filter((b) => a !== b && a.group === b.group)}
                  />
                )}
              </>
            )}
            {tab === "exposure" && <Exposure {...props} />}
            {tab === "geography" && <Geography {...props} />}
            {tab === "financials" && <Financials {...props} />}
            {tab === "events" && <Developments {...props} />}
          </>
        )}
      </div>
    </>
  );
}
