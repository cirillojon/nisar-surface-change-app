import { NavigationStrip } from "./MobileControls.jsx";
import AssetPage from "./AssetPage.jsx";
import { currentProfile, profilePatch, catalog } from "./coverage.js";
import ReportHeadline from "./ReportHeadline.jsx";
import MarketSelect from "./MarketSelect.jsx";
import StudyPanel from "./StudyPanel.jsx";
import { CurveExtras } from "./DeskFinance.jsx";
import DeskPanel from "./DeskPanel.jsx";
import { PanelContext } from "./useDesk.js";
import { Row, Stat } from "./DeskWidgets.jsx";
import { Reports } from "./SupplyPanel.jsx";
import { ContractDetails } from "./ContractDetails.jsx";
import { useRef, useContext, useLayoutEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";

import { useLocation, useNavigationType } from "react-router-dom";
import { areas, amount, dateLabel, events, markets, priceOn, quoteTiming } from "./model.js";
import ResearchHome from "./ResearchHome.jsx";
import ResearchTable from "./ResearchTable.jsx";
import { assets, instruments, macro, titleOf, pct, atObservation, themes } from "./deskModel.js";
import { lensPatch, study } from "./intelligence.js";
import { Change, Day, Line, Reference } from "./DeskWidgets.jsx";
import { assetUrl } from "../../services/api.js";
import {
  priceWindow,
  observationPrices,
  observationTitle,
  deliveryMonth,
  researchHome,
  tableGroup,
  storyWindow,
  compareRows,
  seriesFor,
  matching,
  perps,
  route,
} from "./research.js";
import { Pilot, Weekend } from "./Pilot.jsx";
import { usePilot } from "./usePilot.js";
import { SaveMonitor, Monitor } from "./Monitor.jsx";
import ResearchChart from "./ResearchChart.jsx";
import Briefing from "./Briefing.jsx";

function Timeline({ view, change, points, open }) {
  const { event, days, id, layer, day } = view;
  const list = events.filter((e) => e.goods.includes(id));
  if (!event)
    return (
      <>
        <h3>Event studies</h3>
        {list.map((e) => (
          <button className="mr-item" key={e.id} onClick={() => open(e, e.day)}>
            <span>
              {e.title}
              <small>
                {e.place} · {dateLabel(e.day)}
              </small>
            </span>
            <span>Replay →</span>
          </button>
        ))}
        {!list.length && <p>No matched event study for this benchmark.</p>}
      </>
    );
  return (
    <div className="mr-timeline">
      <div className="mr-row">
        <h3>{event.title}</h3>
        <button onClick={() => change({ ...lensPatch(null), commodity: id })}>All studies</button>
      </div>
      <p>
        {dateLabel(event.day)} · {event.detail}{" "}
        <a href={event.source} target="_blank" rel="noreferrer">
          Source ↗
        </a>
      </p>
      <div className="mr-scenes">
        {days.map((d) => (
          <button key={d} aria-pressed={day === d} onClick={() => change({ date: d }, true)}>
            <img
              loading="lazy"
              alt=""
              src={
                layer === "radar"
                  ? assetUrl("/api/scenes/" + view.frame.items[d])
                  : "/markets/" + event.id + "-" + layer + "-" + d + ".webp"
              }
              onError={(e) => (e.target.style.visibility = "hidden")}
            />
            <span>{dateLabel(d, false)}</span>
          </button>
        ))}
      </div>
      <div className="mr-row">
        <button onClick={() => change({ space: null })}>
          View {dateLabel(day)} on {view.globe ? "globe" : "map"} →
        </button>
        <small>
          {priceOn(points, day)
            ? "Price session · " + dateLabel(priceOn(points, day)[0])
            : "No matching session"}
        </small>
      </div>
      <div className="mr-metrics">
        {[1, 5, 20].map((n) => {
          const move = study(points, event.day, n);
          return (
            <div key={n}>
              <small>
                After {n} session{n === 1 ? "" : "s"}
              </small>
              {move ? (
                <>
                  <b>
                    <Change value={move.move} />
                  </b>
                  <small>{dateLabel(move.after[0])}</small>
                </>
              ) : (
                "—"
              )}
            </div>
          );
        })}
      </div>
      <small>
        Relative to the session on or before {dateLabel(event.day)}. Timing alone cannot establish price
        impact.
      </small>
    </div>
  );
}

function CommodityDetails({ view, change, points, related }) {
  const { id, code } = view;
  const [name, benchmark, unit] = markets[id];
  const relevant = Object.entries(themes).filter(([, t]) => t[2].includes(id));
  const sites = Object.entries(assets).filter(([, r]) => r.id === id && (!code || r.code === code));
  const move = points.length > 1 && study(points, points.at(-2)[0]);
  const links = (key) => change(route(key, view), false, "price");
  return (
    <StudyPanel title={code ? areas[code].name : name + " context"} identity={id + code}>
      {!!related.length && (
        <>
          <h3>Physical activity</h3>
          {related.map((r) => (
            <Row
              key={r.key}
              title={r.name}
              note={
                <>
                  <Day day={r.day} /> · {r.source === "ports" ? "All cargo · " : ""}
                  {r.period || "week"} · {r.label}
                </>
              }
              value={<Change value={r.change} />}
              onClick={() => links(r.key)}
            />
          ))}
        </>
      )}
      {id === "soybeans" && (
        <Row title="Field to port" note="US soybean supply chain" onClick={() => links("journey")} />
      )}
      {!!sites.length && <h3>Related facilities</h3>}
      {sites.map(([key, item]) => (
        <Row
          key={key}
          title={item.name}
          note={item.label + " · " + areas[item.code].name}
          onClick={() => links(key)}
        />
      ))}
      {!!relevant.length && (
        <>
          <h3>Related themes</h3>
          {relevant.map(([key, [label]]) => (
            <Row key={key} title={label} onClick={() => links(key)} />
          ))}
        </>
      )}
      {move?.n > 0 && (
        <div className="fs-card">
          <small>
            {benchmark} · {unit} · <Day day={move.after[0]} />
          </small>
          <Stat label="Latest session">
            <Change value={move.move} />
          </Stat>
          <small>
            {move.similar} of {move.n} earlier daily moves were as large or larger.
          </small>
        </div>
      )}
      <Reports id={id} />
      <Row
        title="Show on map"
        note={code ? areas[code].name : name + " production"}
        onClick={() => change({ space: null })}
      />
    </StudyPanel>
  );
}
function Evidence({ view, change, open, points, commodity }) {
  const { panelOpen, sheet } = useContext(PanelContext);
  const { model, id, code, focus } = view;
  const related = Object.values(model.catalog)
    .filter((r) => r.id === id && (!code || r.code === code || r.destination === code) && r.key !== focus)
    .sort((a, b) => Number(a.source === "ports") - Number(b.source === "ports") || b.day.localeCompare(a.day))
    .slice(0, 4);
  const stories = model.news.filter((n) => n.tags.includes(id) && (!code || n.code === code)).slice(0, 4);
  return (
    <>
      {commodity && <CommodityDetails {...{ view, change, points, related }} />}
      <Timeline {...{ view, change, open, points }} />
      <div className="mr-columns">
        <div>
          {!commodity || !panelOpen || sheet ? (
            <>
              <h3>{code ? areas[code].name : markets[id][0]} · Physical activity</h3>
              {related.map((r) => (
                <button key={r.key} className="mr-item" onClick={() => change(route(r.key, view))}>
                  <span>
                    {r.name}
                    <small>
                      <Day day={r.day} /> · {r.label}
                    </small>
                  </span>
                  <Change value={r.change} />
                </button>
              ))}
              {!related.length && (
                <button className="mr-item" onClick={() => change({ ...lensPatch(null, code), space: null })}>
                  Explore production on the map →
                </button>
              )}
            </>
          ) : (
            <h3>Production & trade</h3>
          )}
          <button className="mr-item" onClick={() => change({ ...lensPatch("ports"), space: null })}>
            Explore ports →
          </button>
        </div>
        <div>
          <h3>Reporting</h3>
          {stories.map((n) => (
            <a className="mr-news" key={n.key} href={n.url} target="_blank" rel="noreferrer">
              <ReportHeadline story={n} />
            </a>
          ))}
          {!stories.length && <p>No matching recent reports.</p>}
        </div>
      </div>
    </>
  );
}

function Physical({ signal, view, change, points }) {
  const cursor = view.params.get("inspect");
  const r = atObservation(signal, cursor);
  const [a, b] = observationPrices(view.id === r.id ? points : [], r);
  const selected = r.day;
  const all = signal.series;
  const rows =
    (cursor && (r.previousDay || cursor) < all.at(-104)?.[0]) || view.params.get("span") === "full"
      ? all
      : all.slice(-104);
  const overall = pct(all.at(-1)[1], all[0][1]);
  return (
    <>
      {r.source === "ports" && (
        <p className="fs-caveat">All cargo · Weekly port estimates cannot identify individual commodities.</p>
      )}
      <div className="mr-metrics mr-result">
        <div>
          <small>{"Change · " + (r.period || "week")}</small>
          <b>
            <Change value={r.change} />
            {r.change == null && "—"}
          </b>
          <small>
            Through <Day day={r.day} />
          </small>
        </div>
        <div>
          <small>Previous {r.period || "week"}</small>
          <b>
            {amount(r.compare)} {r.unit}
          </b>
          <small>
            <Day day={r.previousDay} />
          </small>
        </div>
        <div>
          <small>{markets[view.id][1]} · futures</small>
          <b>{a ? <Change value={pct(b[1], a[1])} /> : "—"}</b>
          <small>
            {a
              ? dateLabel(a[0], a[0].slice(0, 4) !== b[0].slice(0, 4)) + " → " + dateLabel(b[0])
              : "No matching sessions"}
          </small>
        </div>
      </div>
      <ResearchChart
        key={r.key}
        rows={rows}
        unit={r.unit}
        series={observationTitle(r)}
        selected={selected}
        observation={r}
        pick={(inspect) =>
          change({ inspect, date: inspect?.length === 10 ? inspect : null, range: "All" }, true)
        }
        source={
          <>
            {all.length > 104 && (
              <button
                className="mr-text"
                onClick={() =>
                  change({ span: rows === all ? null : "full", inspect: null, date: null }, true)
                }
              >
                {rows === all ? "Recent history" : "Full history"}
              </button>
            )}{" "}
            <Reference source={r.source} /> · Observation dates may precede publication.
          </>
        }
      />
      <details className="mr-note" open={!!r.window}>
        <summary>Evidence & historical context</summary>
        {overall != null && (
          <p>
            Full series · <Day day={all[0][0]} /> to <Day day={rows.at(-1)[0]} /> · <Change value={overall} />
          </p>
        )}
        {r.season && (
          <p>
            <Change value={r.season.difference} /> vs seasonal median · {amount(r.season.median)} {r.unit}{" "}
            across {r.season.prior.length} historical matches
          </p>
        )}
        {r.window && (
          <>
            <h3>Four weeks by destination</h3>
            {["china", "rest", "total"].map((k, i) => (
              <div className="mr-item" key={k}>
                <span>
                  {["China", "Other destinations", "All destinations"][i]}
                  <small>
                    {amount(r.window.prev[k])} → {amount(r.window.now[k])} t
                  </small>
                </span>
                <Change value={pct(r.window.now[k], r.window.prev[k])} />
              </div>
            ))}
          </>
        )}
      </details>
    </>
  );
}

function Curve({ view, change }) {
  const { curve, day } = view.records.strips[view.id];
  // Map links can carry a month pair. A direct Research visit has no desk selection.
  const [start, end] = (view.sub || "").split("_");
  const selected = view.params.get("maturity") || start;
  const second = view.params.get("farMonth") || end;
  const unit = markets[view.id][2];
  const index = Math.max(
    0,
    curve.findIndex((r) => r[0] === selected),
  );
  const near = curve[index];
  const far = curve.find(([m]) => m === second && m !== near[0]) || curve[index + 1] || curve[index - 1];
  return (
    <>
      <StudyPanel title="Delivery pair" identity={view.id}>
        <small>
          {markets[view.id][1]} · {dateLabel(day)} · {unit}
        </small>
        <section className="fs-card fs-pair">
          {[near, far].filter(Boolean).map(([month, symbol, value], i) => (
            <div key={i}>
              <span>
                {deliveryMonth(month)}
                <small>{symbol}</small>
              </span>
              <b>{amount(value)}</b>
            </div>
          ))}
          {far && (
            <Stat label="First − second">
              {near[2] > far[2] ? "+" : ""}
              {amount(near[2] - far[2])} {unit}
            </Stat>
          )}
        </section>
        {far && <small>A positive spread means the first delivery costs more.</small>}
        <h3>Versus nearest delivery</h3>
        {![near, far].includes(curve[0]) && (
          <small>
            {curve[0][1]} · {deliveryMonth(curve[0][0])}
          </small>
        )}
        {[near, far].filter(Boolean).map(([month, symbol, value]) => (
          <Stat label={symbol} key={month}>
            {month === curve[0][0] ? "Nearest" : <Change value={pct(value, curve[0][2])} />}
          </Stat>
        ))}
        <CurveExtras view={view} />
      </StudyPanel>
      {far && (
        <div className="mr-row mr-spread">
          <span>Calendar spread</span>
          <select
            aria-label="First delivery month"
            value={near[0]}
            onChange={(e) => change({ maturity: e.target.value }, true)}
          >
            {curve.map(([m]) => (
              <option key={m} value={m}>
                {deliveryMonth(m)}
              </option>
            ))}
          </select>
          <span>−</span>
          <select
            aria-label="Second delivery month"
            value={far[0]}
            onChange={(e) => change({ farMonth: e.target.value }, true)}
          >
            {curve
              .filter(([m]) => m !== near[0])
              .map(([m]) => (
                <option key={m} value={m}>
                  {deliveryMonth(m)}
                </option>
              ))}
          </select>
          <b>
            {amount(near[2] - far[2])} {unit}
          </b>
        </div>
      )}
      <ResearchChart
        key={view.id}
        rows={curve.map(([m, , v]) => [m, v])}
        curve
        unit={markets[view.id][2]}
        series="Delivery month"
        selected={curve[index][0]}
        pick={(maturity) => change({ maturity }, true)}
        source={
          <>
            Yahoo Finance · {dateLabel(day)} · same-session daily close by delivery month. Spread equals the
            first selected delivery price minus the second.
          </>
        }
      />
      {curve.map(([month, key, v]) => (
        <button
          key={key}
          className="mr-item"
          aria-pressed={month === curve[index][0]}
          onClick={() => change({ maturity: month }, true)}
        >
          <span>
            <Day day={month} /> · {key}
          </span>
          <b>{amount(v)}</b>
        </button>
      ))}
      <button
        className="mr-item"
        onClick={() =>
          change({
            ...route("curves", view),
            space: null,
            sub: far ? [near[0], far[0]].sort().join("_") : null,
          })
        }
      >
        Open curve on map →
      </button>
    </>
  );
}

function Company({ ticker, series, view, change }) {
  const filings = view.records.filings?.[ticker];
  const last = series.at(-1);
  const sites = Object.entries(assets).filter(([, a]) => a.companies[ticker]);
  return (
    <>
      <div className="mr-row">
        <span>
          {ticker} · {amount(last?.[1])} USD &nbsp; <Change value={pct(last?.[1], series.at(-2)?.[1])} /> · 1
          session
        </span>
        <small>
          <Day day={last?.[0]} /> · delayed
        </small>
      </div>
      {sites.map(([key, a]) => (
        <details className="mr-note" key={key} open>
          <summary>
            {a.name} · {a.label} · {a.companies[ticker]}
          </summary>
          <p>
            {a.note} <Reference url={a.url}>Source</Reference>
          </p>
          {Object.entries(a.companies).map(([k, share]) => (
            <button
              className="mr-item"
              disabled={k === ticker}
              key={k}
              onClick={() => change({ vs: k, studyMode: "price" })}
            >
              <span>
                {k} · {share}
              </span>
              {k !== ticker && "Compare →"}
            </button>
          ))}
          <div className="mr-links">
            {a.links.map((k) => (
              <button key={k} onClick={() => change(route(k, view))}>
                {titleOf(k, view.model)}
              </button>
            ))}
            <button onClick={() => change({ ...route(key, view), space: null })}>View site →</button>
          </div>
        </details>
      ))}
      {filings && (
        <>
          <h3>Disclosures</h3>
          {filings.reports.slice(0, 4).map((r) => (
            <a
              className="mr-item"
              key={r.accession}
              href={
                "https://www.sec.gov/Archives/edgar/data/" +
                filings.cik +
                "/" +
                r.accession.replaceAll("-", "") +
                "/" +
                r.accession +
                "-index.htm"
              }
              target="_blank"
              rel="noreferrer"
            >
              {ticker} · {r.form} ↗<small>{r.accepted.slice(0, 16).replace("T", " ")} UTC</small>
            </a>
          ))}
        </>
      )}
    </>
  );
}

function Price({ view, change, open, query, points, story }) {
  const { id, records, focus, params, event } = view;
  if (
    (Object.hasOwn(instruments, focus) || Object.hasOwn(macro, focus)) &&
    !seriesFor(focus, records)?.length
  )
    return <p role="status">No published history for {focus}.</p>;
  const ticker = seriesFor(focus, records) ? focus : null;
  const unit = ticker ? macro[ticker]?.[1] || "USD" : markets[id][2];
  const name = ticker || markets[id][1];
  const key = params.get("vs");
  const vs = !macro[ticker] && Object.hasOwn(instruments, key) && key !== ticker ? key : null;
  const range = ["1M", "1Y", "All"].includes(params.get("range")) ? params.get("range") : "1Y";
  const n = ticker ? Number(["5", "21", "63"].includes(view.sub) ? view.sub : 21) : null;
  const series = ticker ? seriesFor(ticker, records) : points;
  const report = story && storyWindow(series, story);
  const reading = view.model.catalog[focus];
  const activity =
    reading && params.get("studyMode") === "price" ? atObservation(reading, params.get("inspect")) : null;
  const [from, to] = observationPrices(series, activity);
  const relevant = event
    ? series.filter(([d]) => Math.abs(Date.parse(d) - Date.parse(event.day)) <= 86400000 * 45)
    : series;
  const rows =
    report && !params.has("range")
      ? report.rows
      : from && !params.has("range")
        ? series.filter(([d]) => d >= from[0] && d <= to[0])
        : ticker
          ? series.slice(-n)
          : event
            ? relevant
            : priceWindow(relevant, range);
  const comparison = vs ? compareRows(rows, records.securities?.[vs] || []) : rows;
  const selected = priceOn(
    comparison,
    view.quote || view.day || view.cursor || report?.after?.[0] || "",
  )?.[0];
  const pair = vs && (comparison.find((r) => r[0] === selected) || comparison.at(-1));
  const choices = ticker
    ? [
        ["5", "1W"],
        ["21", "1M"],
        ["63", "3M"],
      ]
    : [
        ["1M", "1M"],
        ["1Y", "1Y"],
        ["All", "All"],
      ];
  const signal = view.model.catalog[focus];

  if (signal && view.params.get("studyMode") !== "price")
    return <Physical {...{ signal, view, change, points }} />;
  return (
    <>
      <ResearchChart
        key={[name, event?.id].join("/")}
        tools={
          (!macro[ticker] || !event) && (
            <div className="mr-quote-tools">
              {!macro[ticker] && (
                <MarketSelect
                  caption={vs ? vs + " · " + instruments[vs][0] : "Compare with"}
                  aria-label="Compare with"
                  value={vs || ""}
                  onChange={(e) => change({ vs: e.target.value || null, studyMode: "price" })}
                >
                  <option value="">Compare with…</option>
                  {Object.entries(instruments)
                    .filter(([k]) => k !== ticker)
                    .map(([k, [v]]) => (
                      <option key={k} value={k}>
                        {k} · {v}
                      </option>
                    ))}
                </MarketSelect>
              )}
              {!event && (
                <div className="mr-tabs" role="group" aria-label="Price history">
                  {(report || from) && (
                    <button
                      aria-pressed={!params.has("range")}
                      onClick={() => change({ range: null, date: null }, true)}
                    >
                      {report ? "Report" : "Matched"}
                    </button>
                  )}
                  {choices.map(([k, v]) => (
                    <button
                      key={k}
                      aria-pressed={
                        ticker ? Number(k) === n : !((report || from) && !params.has("range")) && range === k
                      }
                      onClick={() => change(ticker ? { sub: k, date: null } : { range: k, date: null }, true)}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              )}
              {pair && (
                <SaveMonitor name={name + " / " + vs} comparison={[pair[0], pair[3], pair[4]]} view={view} />
              )}
            </div>
          )
        }
        loading={
          (!ticker && query.isPending) || (view.deskPending && !!(vs || instruments[focus] || macro[focus]))
        }
        rows={comparison}
        reportWindow={!!report && !params.has("range")}
        selected={selected}
        pick={(date) => change(event ? { date: date || event.day, quote: date } : { date }, true)}
        events={
          report
            ? [{ day: report.day, title: story.via === "GDELT" ? "Indexed" : "Published", id: story.key }]
            : ticker
              ? []
              : events.filter((e) => e.goods.includes(id))
        }
        unit={vs ? "Δ" : unit}
        series={name + (vs ? " · " + unit : "")}
        second={vs && vs + " · USD"}
        source={
          vs
            ? "Change since the first shared session · matching dates only · Yahoo Finance"
            : ticker
              ? macro[ticker]
                ? "FRED / Cboe · published observations"
                : "Yahoo Finance · delayed"
              : query.isError
                ? "Saved history or unavailable"
                : (query.data?.symbol?.endsWith("0") ? "Sina" : "Yahoo Finance") +
                  " · " +
                  quoteTiming(query) +
                  " · continuous futures may roll"
        }
      />
      {report && (
        <div className="mr-news-study">
          <div className="mr-row">
            <a href={story.url} target="_blank" rel="noreferrer">
              {story.publisher} · {story.via === "GDELT" ? "Indexed" : "Published"}{" "}
              {story.at.slice(0, 16).replace("T", " ")} UTC&nbsp;↗
            </a>
            {!view.parent && (
              <button
                onClick={() =>
                  change({
                    ...lensPatch(null),
                    space: "briefing",
                    briefView: "reports",
                    reports: params.get("reports"),
                    topic: params.get("topic"),
                  })
                }
              >
                Reporting →
              </button>
            )}
          </div>
          {report.after && report.before ? (
            <p>
              First later daily close · <Change value={pct(report.after[1], report.before[1])} /> ·{" "}
              {report.before[0]} ({amount(report.before[1])}) → {report.after[0]} ({amount(report.after[1])}){" "}
              {unit}
            </p>
          ) : report.before && !report.after && series.at(-1)?.[0] <= report.day ? (
            <p>
              Prior close · {report.before[0]} · {amount(report.before[1])} {unit}
              <small>Awaiting the next daily observation.</small>
            </p>
          ) : (
            <p>No matched pair of daily sessions within seven days.</p>
          )}
          <small>Daily observations skip the report date. Timing alone cannot establish impact.</small>
          {story.items.length > 1 && (
            <details>
              <summary>Other sources · {story.items.length - 1}</summary>
              {story.items.slice(1).map((n) => (
                <a key={n.url} className="mr-item" href={n.url} target="_blank" rel="noreferrer">
                  {n.publisher} · {n.title} ↗
                </a>
              ))}
            </details>
          )}
        </div>
      )}
      {ticker && instruments[ticker] && <Company {...{ view, change, ticker, series }} />}
      {ticker && (
        <button className="mr-item" onClick={() => change({ ...lensPatch(null), commodity: id })}>
          ← Return to {markets[id][1]}
        </button>
      )}
      {!ticker && !story && (
        <Evidence {...{ view, change, open, points }} commodity={!focus || focus === "curves"} />
      )}
    </>
  );
}
// One underline follows the actual label, including compact mode and font changes.
function SectionIndicator({ tab, tabs, compact, select, asset = false }) {
  const [overflow, setOverflow] = useState([]);
  const items = Object.keys(tabs).join(",");
  const line = useRef(null);
  useLayoutEffect(() => {
    const bar = line.current;
    const strip = bar.parentElement;
    const active = strip.querySelector('button[aria-pressed="true"] span');
    if (!active) return;
    const buttons = Array.from(strip.querySelectorAll("button"));
    const more = strip.querySelector(".mk-selector");
    function position() {
      // Keep the active tool visible. Only whole labels fit beside the overflow menu.
      if (more) {
        for (const button of buttons) button.hidden = false;
        more.hidden = false;
        const gap = parseFloat(getComputedStyle(strip).columnGap) || 0;
        const widths = buttons.map((button) => button.offsetWidth + gap);
        const room = strip.clientWidth + gap - Math.min(0, buttons[0].offsetLeft);
        more.hidden = widths.reduce((total, width) => total + width, 0) <= room;
        if (!more.hidden) {
          let spare = room - more.offsetWidth - gap - widths[buttons.indexOf(active.parentElement)];
          buttons.forEach((button, i) => {
            if (button === active.parentElement) return;
            button.hidden = widths[i] > spare;
            if (!button.hidden) spare -= widths[i];
          });
        }
        const keys = items.split(",").filter((_, i) => buttons[i].hidden);
        setOverflow((prev) => (prev.join() === keys.join() ? prev : keys));
      }
      const nav = strip.getBoundingClientRect();
      const label = active.getBoundingClientRect();
      const y = active.parentElement.getBoundingClientRect().bottom - nav.bottom + 6;
      bar.style.transform = `translate(${label.left - nav.left}px, ${y}px) scaleX(${label.width / 100})`;
    }
    // Measure the first selection without sweeping in from a default width.
    bar.style.transition = bar.style.transform ? "" : "none";
    position();
    const observer = new ResizeObserver(position);
    observer.observe(strip);
    if (!more) for (const button of buttons) observer.observe(button);
    return () => {
      observer.disconnect();
      for (const button of buttons) button.hidden = false;
    };
  }, [tab, items, compact]);
  return (
    <>
      {compact && (
        <MarketSelect
          caption="More"
          aria-label={asset ? "More asset research" : "More research tools"}
          value=""
          onChange={(e) => select(e.target.value)}
        >
          <option disabled value="">
            More
          </option>
          {overflow.map((k) => (
            <option key={k} value={k}>
              {tabs[k]}
            </option>
          ))}
        </MarketSelect>
      )}
      <i className="mr-indicator" aria-hidden="true" ref={line} />
    </>
  );
}

const returns = new Map();
function savePosition(key, top, focus) {
  if (returns.size >= 30 && !returns.has(key)) returns.delete(returns.keys().next().value);
  returns.set(key, { top, focus });
}
export default function Studio({ view, query, change, active, watch, open, compact, phone }) {
  const { id, params, focus, records, model } = view;

  const panel = useContext(PanelContext);
  const profile = currentProfile(view);
  const briefing = view.space === "briefing";
  const mode = params.get("studyMode");
  const matched = matching(seriesFor(focus, records) ? focus : id);
  const coin = Object.hasOwn(perps, params.get("contract")) ? params.get("contract") : matched;
  const signal = model.catalog[focus];
  const archive = usePilot("history", active);
  const disabled = archive.error?.disabled;
  const available = !!archive.data && !disabled;
  const separate = coin && coin !== matched && params.has("contract");
  const hasCurve = !!records.strips?.[id]?.curve?.length;
  const curveId =
    hasCurve && params.has("commodity")
      ? id
      : records.strips?.oil?.curve?.length
        ? "oil"
        : Object.keys(records.strips || {}).find((key) => markets[key] && records.strips[key]?.curve?.length);
  const standaloneCurve = !hasCurve || !!seriesFor(focus, records) || view.home || !params.has("commodity");
  const tabs = {
    home: "All markets",
    ...(signal ? { physical: "Activity" } : {}),
    price: separate ? markets[id][1] + " price" : "Price",
    ...(curveId ? { curve: separate || standaloneCurve ? markets[curveId][1] + " curve" : "Curve" } : {}),
    table: "Table",
    ...(!phone || mode === "following" ? { following: "Following" } : {}),
    // Reserve both positions during the first fetch. Phone tabs share the row width.
    ...(available || archive.isPending || mode === "perp" ? { perp: "Perps" } : {}),
    ...(available || archive.isPending || mode === "weekend" ? { weekend: "Weekends" } : {}),
  };
  const tab = view.home
    ? "home"
    : Object.hasOwn(tabs, mode) && (mode !== "curve" || hasCurve)
      ? mode
      : signal
        ? "physical"
        : focus === "curves" && hasCurve
          ? "curve"
          : view.desk === "following" && !focus
            ? "following"
            : "price";
  const stream =
    active &&
    !briefing &&
    !disabled &&
    (["perp", "following"].includes(tab) ||
      ((tab === "table" || view.home) && ["perps", "all"].includes(tableGroup(view))));
  const live = usePilot("board", stream);

  const board = live.isError ? null : live.data,
    history = archive.data;
  const span = ["24", "720"].includes(params.get("span")) ? params.get("span") : "168";
  const heading = useRef(null);
  const subject =
    (signal ? observationTitle(signal) : titleOf(focus, model)) ||
    view.event?.title ||
    (view.code ? areas[view.code].name + " · " : "") + markets[id][1];
  const story = model.news.find((r) => r.key === focus);
  const context = themes[focus];
  const points = query.data?.points || [];
  const location = useLocation();
  const navigation = useNavigationType();
  const reports = briefing && params.get("briefView") === "reports";
  useLayoutEffect(() => {
    const root = heading.current;
    if (view.deskPending) return;
    // Router replaces (sorting, filtering, dates) get a new key without scrolling.
    if (navigation === "REPLACE") {
      savePosition(location.key, root.scrollTop);
      return;
    }
    const previous =
      (navigation === "POP" && returns.get(location.key)) ||
      (navigation === "PUSH" && returns.get(location.state?.resumeKey));
    if (previous) {
      const target =
        previous.focus && root.querySelector('[data-return="' + CSS.escape(previous.focus) + '"]');
      if (target?.closest("details")) target.closest("details").open = true;
      root.scrollTop = previous.top;
      (target?.matches("tr") ? target.querySelector("button") : target)?.focus({ preventScroll: true });
    } else root.scrollTop = 0;
  }, [location.key, location.state?.resumeKey, navigation, view.deskPending]);
  function remember(e) {
    // A sidebar shortcut can leave the page without a click inside the main article.
    const focus = e.target.closest("[data-return]")?.dataset.return;
    if (!focus && (e.type !== "scroll" || returns.get(location.key)?.top === heading.current.scrollTop))
      return;
    savePosition(location.key, heading.current.scrollTop, focus);
  }
  const derivative = tab === "perp" || tab === "weekend";
  const label = view.home
    ? "Market research"
    : tab === "curve"
      ? markets[id][1] + " futures"
      : tab === "table"
        ? "Market data"
        : tab === "following"
          ? "Following"
          : derivative
            ? coin
              ? perps[coin][0]
              : tab === "perp"
                ? "Perpetuals"
                : "Weekend replay"
            : tab === "price" && signal
              ? markets[id][1]
              : story?.title || subject;
  const selectTab = (k) => {
    if (k === tab) return;
    if (k === "home") return view.backToResearch ? view.backToResearch() : change(researchHome);
    if (k === "following")
      return view.parent?.label === "Following"
        ? view.parent.go()
        : change({ studyMode: k }, false, "research");
    const neutral = view.home || (!params.has("commodity") && !focus && !params.has("contract"));
    if (neutral && k === "price") {
      if (params.has("commodity")) return change({ studyMode: k });
      return change({ ...route("SPY", view), studyMode: k, sub: params.get("sub") });
    }
    if (k === "curve" && standaloneCurve) {
      return change({ ...lensPatch(null), commodity: curveId, studyMode: k });
    }
    if (k === "perp" || k === "weekend") {
      const first =
        neutral && !coin
          ? k === "weekend"
            ? Object.keys(perps).find((key) => history?.[key]?.weeks?.length)
            : matching("oil")
          : coin;
      return change(first ? { contract: first, studyMode: k } : { studyMode: k });
    }
    if (view.home && k === "table") return change({ studyMode: k, group: tableGroup(view) });
    if (k === "table")
      return change(
        { studyMode: k, group: derivative ? "perps" : tab === "curve" ? "curves" : null },
        false,
        "study",
      );
    if (view.desk === "following" && !focus) return change({ ...lensPatch(null), studyMode: k });
    if (params.has("contract"))
      return change({ studyMode: k, contract: null, inspect: null, weekend: null, group: null });
    change({ studyMode: k, range: signal ? null : params.get("range"), weekend: null });
  };
  const canProfile = tab === "price" && !story && (!focus || catalog[focus]);
  const openProfile = () => change(profilePatch(focus || id), false, "price study");
  const subtitle =
    tab === "perp"
      ? "Hyperliquid · Perpetual"
      : tab === "weekend"
        ? "Historical replay"
        : tab === "following"
          ? "On this device"
          : tab === "table"
            ? "Research"
            : story
              ? (view.parent?.label === "reporting" ? "" : "Reporting · ") + markets[id][1]
              : signal && tab === "physical"
                ? markets[id][0] + " · " + (signal.period || "week")
                : Object.hasOwn(instruments, focus)
                  ? (instruments[focus][2] ? "Fund" : "Company") + " · " + focus
                  : Object.hasOwn(macro, focus)
                    ? "Macro · " + focus
                    : "Research · " + markets[id][0];
  return (
    <div className="mr-studio" ref={heading} onScroll={remember} onClickCapture={remember} tabIndex={-1}>
      <div
        className="mr-inner"
        data-following={(view.space === "research" && tab === "following") || undefined}
      >
        {view.deskPending ? (
          <p role="status">Loading research…</p>
        ) : briefing ? (
          <Briefing {...{ view, watch, change, history, reports, active, phone }} />
        ) : profile ? (
          <AssetPage
            key={profile.key}
            asset={profile}
            {...{ view, query, change, watch, compact, SectionIndicator, available }}
          />
        ) : focus?.startsWith("news-") && !story && tab === "price" ? (
          <>
            <small>Reporting · {markets[id][0]}</small>
            <h2 id="mr-heading">Story unavailable</h2>
            <p role="status">
              This story is missing from the current feed. Its price comparison cannot be verified.
            </p>
            <div className="mr-links">
              <button
                onClick={() =>
                  change({ ...lensPatch(null), space: "briefing", brief: "market", briefView: "reports" })
                }
              >
                Current reporting →
              </button>
              <button onClick={() => change({ ...lensPatch(null), commodity: id, studyMode: "price" })}>
                Open {markets[id][1]} price →
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mr-row mr-subject">
              <div className="mr-title">
                <small>
                  {phone && tab === "following" && !view.parent && (
                    <>
                      <button className="mr-return" onClick={() => change(researchHome)}>
                        ← Research
                      </button>{" "}
                      ·{" "}
                    </>
                  )}
                  {view.parent && (
                    <span className="mr-breadcrumb">
                      <button className="mr-return" onClick={view.parent.go}>
                        ← Back to {view.parent.label}
                      </button>{" "}
                      ·{" "}
                    </span>
                  )}
                  {view.home ? dateLabel(model.today) + " · UTC" : subtitle}
                  {derivative && coin ? " · " + coin : ""}
                </small>
                <h2 id="mr-heading" tabIndex={-1} aria-live="polite">
                  {phone && canProfile ? (
                    <button
                      className="fm-profile"
                      aria-label={"Research profile · " + label}
                      onClick={openProfile}
                    >
                      <span className="mr-page-label">{label}</span>
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </button>
                  ) : (
                    <span key={tab} className="mr-page-label">
                      {label}
                    </span>
                  )}
                </h2>
              </div>
              <div className="mr-links">
                {compact && view.home && (
                  <button
                    className="fm-jump"
                    onClick={() => {
                      const directory = heading.current.querySelector(".rh-explorer");
                      directory?.focus({ preventScroll: true });
                      directory?.scrollIntoView({
                        block: "start",
                        behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
                          ? "instant"
                          : "smooth",
                      });
                    }}
                  >
                    Markets ↓
                  </button>
                )}
                {canProfile && !phone && <button onClick={openProfile}>Research profile →</button>}
                {tab === "perp" && coin && !disabled && (live.isPending || board?.quotes?.[coin]) && (
                  <SaveMonitor
                    key={coin}
                    pending={live.isPending}
                    compact={phone}
                    view={view}
                    name={perps[coin][0] + " · " + coin}
                    {...{ coin, board }}
                  />
                )}
                {!view.home && !derivative && tab !== "table" && tab !== "following" && (
                  <button
                    title={(watch.saved ? "Unfollow " : "Follow ") + watch.current.name}
                    aria-label={(watch.saved ? "Unfollow " : "Follow ") + watch.current.name}
                    className="mr-follow"
                    data-port={signal?.source === "ports" || undefined}
                    aria-pressed={watch.saved}
                    onClick={() => watch.toggle()}
                  >
                    {watch.saved
                      ? "Following"
                      : !phone && signal?.source === "ports"
                        ? "+ Follow port exports"
                        : "+ Follow"}
                  </button>
                )}
              </div>
            </div>
            <NavigationStrip
              as="nav"
              className="mr-sections"
              aria-label="Research tools"
              data-tools={phone || undefined}
            >
              {Object.entries(tabs).map(([k, v]) => (
                <button
                  key={k}
                  aria-pressed={tab === k}
                  aria-label={k === "home" ? "All markets" : undefined}
                  onClick={() => selectTab(k)}
                  title={
                    (k === "curve" && standaloneCurve) || (separate && (k === "price" || k === "curve"))
                      ? v
                      : undefined
                  }
                >
                  <span>
                    {k === "price" ? (
                      "Price"
                    ) : k === "curve" ? (
                      "Curve"
                    ) : phone && k === "home" ? (
                      <>
                        All<span className="fm-home-tail"> markets</span>
                      </>
                    ) : (
                      v
                    )}
                  </span>
                </button>
              ))}
              {separate && derivative && !compact && (
                <small className="mr-basis">
                  Price{tabs.curve ? " & curve" : ""} · {markets[id][1]}
                </small>
              )}
              <SectionIndicator {...{ tab, tabs, compact }} select={selectTab} />
            </NavigationStrip>
            <div key={tab} className="mr-pane">
              {derivative && <ContractDetails {...{ coin, view, change, board, history, disabled }} />}
              {(tab === "physical" || tab === "price") && focus && focus !== "curves" && (
                <StudyPanel bare>
                  <DeskPanel
                    {...{ view, points, change, open, watch, compact }}
                    locate={panel.locate}
                    explore={panel.explore}
                    onHighlight={panel.onHighlight}
                  />
                </StudyPanel>
              )}
              {view.home ? (
                <ResearchHome {...{ view, change, board, history, disabled, watch }} />
              ) : derivative && disabled ? (
                <>
                  <p role="status">Continuous market data is unavailable in this workspace.</p>
                  <button className="mr-item" onClick={() => selectTab("price")}>
                    Open {seriesFor(focus, records) ? focus : markets[id][1]} price →
                  </button>
                </>
              ) : tab === "table" ? (
                <ResearchTable {...{ view, change, board, history, disabled, watch }} />
              ) : tab === "following" ? (
                <Monitor {...{ view, watch, board, history, change }} />
              ) : tab === "perp" ? (
                <>
                  {coin ? (
                    <Pilot
                      {...{ coin, board, history, change, span, view }}
                      loadingBoard={live.isPending}
                      loadingHistory={archive.isPending}
                    />
                  ) : (
                    <>
                      <p>
                        We don’t track a perpetual for {subject}. Choose another contract to inspect its own
                        market.
                      </p>
                      <ResearchTable {...{ view, change, board, history, disabled, watch }} fixed="perps" />
                    </>
                  )}
                  {separate && (
                    <p>
                      No matching daily series for {perps[coin][0]}. {markets[id][1]} is a separate benchmark.
                    </p>
                  )}
                </>
              ) : tab === "weekend" ? (
                archive.isPending ? (
                  <p role="status">Loading weekend sessions…</p>
                ) : (
                  <Weekend {...{ coin, history, view, change }} />
                )
              ) : tab === "curve" ? (
                <Curve {...{ view, change }} />
              ) : (
                <>
                  <Price {...{ view, change, open, query, points, story }} />
                  {signal && tab === "physical" && <Evidence {...{ view, change, open, points }} />}
                  {context && (
                    <>
                      <h3>Companies & funds</h3>
                      {context[3].map((k) => (
                        <button
                          className="mr-item"
                          onClick={() => change(route(k, view), false, "theme")}
                          key={k}
                        >
                          {instruments[k][0]}
                          <Line mini series={records.securities?.[k]} />
                        </button>
                      ))}
                    </>
                  )}
                  {matched && available && (
                    <button
                      className="mr-item"
                      onClick={() => change({ studyMode: "perp", contract: matched })}
                    >
                      Inspect {matched} perpetual <ArrowUpRight size={14} />
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
        {view.deskError && <p role="status">Some research records are unavailable.</p>}
      </div>
    </div>
  );
}
