import { NavigationStrip } from "./MobileControls.jsx";
import StudyPanel from "./StudyPanel.jsx";
import { PanelContext } from "./useDesk.js";
import { Row } from "./DeskWidgets.jsx";
import { PortContext } from "./SupplyPanel.jsx";
import { useContext, useId, useState } from "react";
import Reporting, { ReportingBack } from "./Reporting.jsx";
import { useBenchmark } from "./useMarketFeeds.js";
import MarketPeek from "./MarketPeek.jsx";
import { dateLabel, markets } from "./model.js";
import { fmt, signed, sources, pct, rankSignals } from "./deskModel.js";
import { Day, Change, Reference } from "./DeskWidgets.jsx";
import {
  route,
  matching,
  replayStats,
  perps,
  followedMarkets,
  observationTitle,
  observationPrices,
  descriptionOf,
} from "./research.js";
import { Schedule } from "./Monitor.jsx";

const axisNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });

function LeadChart({ reading }) {
  const gradient = useId();
  const rows = reading.series.slice(-20);
  if (rows.length < 2) return null;
  const start = rows[0][0],
    end = rows.at(-1)[0];
  const values = rows.map((row) => row[1]);
  const low = Math.min(...values),
    high = Math.max(...values);
  const duration = Date.parse(end) - Date.parse(start);
  if (!duration) return null;
  const points = rows.map(([day, value]) => [
    (1000 * (Date.parse(day) - Date.parse(start))) / duration,
    high === low ? 50 : 90 - (80 * (value - low)) / (high - low),
  ]);
  const line = points.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" ");
  const prior = points[rows.findIndex(([day]) => day === reading.previousDay)];
  const last = points.at(-1);
  return (
    <span className="mr-lead-chart">
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".26" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0 10H1000 M0 90H1000"
          stroke="currentColor"
          strokeOpacity=".13"
          vectorEffect="non-scaling-stroke"
        />
        <polygon points={"0,100 " + line + " 1000,100"} fill={"url(#" + gradient + ")"} />
        {prior && (
          <path
            d={"M0 " + prior[1] + "H1000"}
            stroke="currentColor"
            strokeDasharray="3 4"
            strokeOpacity=".5"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      {prior && <i style={{ left: prior[0] / 10 + "%", top: prior[1] + "%" }} />}
      <i className="mr-end" style={{ left: "100%", top: last[1] + "%" }} />
      <small className="mr-high">{axisNumber.format(high)}</small>
      {high !== low && <small className="mr-low">{axisNumber.format(low)}</small>}
      <small className="mr-dates">
        <Day day={start} />
        <Day day={end} />
      </small>
    </span>
  );
}

function periodPair(from, to) {
  if (!from || !to) return null;
  const short = (day) => (day.length === 10 ? dateLabel(day, from.slice(0, 4) !== to.slice(0, 4)) : day);
  return short(from) + " – " + short(to);
}

function Lead({ r, view, change, active }) {
  const { data } = useBenchmark(r.id, active);
  const [a, b] = observationPrices(data?.points || [], r);
  const source = view.sources[r.source];
  const stamp = source?.success?.slice(0, 16).replace("T", " ");
  const target = route(r.key, view);
  return (
    <article className="mr-lead" data-direction={r.change < 0 ? "down" : r.change > 0 ? "up" : undefined}>
      <div className="mr-row">
        <small>
          {!observationTitle(r).toLowerCase().includes(descriptionOf(r).toLowerCase()) &&
            descriptionOf(r) + " · "}
          <Day day={r.day} />
        </small>
        <Reference source={r.source}>{sources[r.source]?.[0] || r.source}</Reference>
      </div>
      <button data-return={"lead-" + r.key} onClick={() => change(target, false, "briefing")}>
        <span className="mr-lead-title">{observationTitle(r)}</span>
        <div className="mr-move">
          <strong>{signed(r.change, 2)}%</strong>
          <small>vs prior {r.period || "week"}</small>
        </div>
        <LeadChart reading={r} />
      </button>
      <div className="mr-matched">
        <div>
          <small>Previous</small>
          <b>
            {fmt(r.compare, r.unit === "t" ? 0 : 2)}
            {r.unit === "%" ? "" : " "}
            {r.unit}
          </b>
        </div>
        <div>
          <small>Latest{r.source === "ports" ? " · all cargo" : ""}</small>
          <b>{r.label}</b>
        </div>
        <div>
          <small>{r.id === "soybeans" ? "Soybean" : markets[r.id][0]} futures</small>
          {a && b ? <Change value={pct(b[1], a[1])} /> : <b>—</b>}
        </div>
      </div>
      <div className="fm-periods">
        <span>{periodPair(r.previousDay, r.day)}</span>
        {a && b && <span>{periodPair(a[0], b[0])}</span>}
      </div>
      <div className="mr-links">
        <button
          data-return={"inspect-" + r.key}
          aria-label={"Inspect history · " + r.name}
          onClick={() => change(target, false, "briefing")}
        >
          Inspect history →
        </button>
        <button
          aria-label={"Locate on map · " + r.name}
          data-return={"map-" + r.key}
          onClick={() => change({ ...target, space: null }, false, "briefing")}
        >
          Locate on map
        </button>
      </div>
      <details className="mr-reason">
        <summary>Details &amp; sources</summary>
        <p>
          {fmt(r.compare, r.unit === "t" ? 0 : 2)} → {r.label} · <Day day={r.previousDay} /> –{" "}
          <Day day={r.day} />
        </p>
        {r.key === "chinaFlow" && r.window && (
          <p>
            Other destinations <Change value={pct(r.window.now.rest, r.window.prev.rest)} />
            {r.window.contribution > 0 && r.window.contribution <= 100 && (
              <>
                {" "}
                · China accounted for {fmt(r.window.contribution)}% of the change across five US export
                regions.
              </>
            )}
          </p>
        )}
        {r.source === "ports" && (
          <p>Port estimates cover all cargo and cannot identify individual commodities.</p>
        )}
        {a && (
          <p>
            {markets[r.id][1]} futures · <Day day={a[0]} /> – <Day day={b[0]} />. Prices may move for other
            reasons.
          </p>
        )}

        {r.season && (
          <small>
            <Change value={r.season.difference} /> vs seasonal median · {r.season.prior.length} historical
            matches
          </small>
        )}
        <small>
          {stamp && "Retrieved " + stamp + " UTC. "}Observation date shown. Publication time unavailable.
        </small>
      </details>
    </article>
  );
}
function BriefIndex({ view, change, lead, groups, news, ids, filter }) {
  const { sheet, showPanel } = useContext(PanelContext);
  const [selected, select] = useState("");
  const picked = selected ? groups.find((list) => list[0].group === selected)?.[0] : lead;
  function jump(selector, name) {
    select(name);
    if (sheet) showPanel(false);
    requestAnimationFrame(() => {
      const el = document.querySelector(".mr-studio " + selector);
      if (!el) return;
      if (el.matches("details")) el.open = true;
      el.tabIndex = -1;
      el.focus({ preventScroll: true });
      el.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    });
  }
  return (
    <StudyPanel
      title={
        (filter === "market" ? markets[view.id][0] : filter === "saved" ? "Following" : "Global") +
        " overview"
      }
    >
      <MarketPeek view={view} change={change} initial={picked?.id || lead?.id || view.id} parent="briefing" />
      {groups.slice(0, 5).map(([first, ...rest], i) => (
        <Row
          key={first.group}
          title={first.group}
          value={rest.length + 1}
          active={selected ? selected === first.group : picked?.group === first.group}
          onClick={() => jump(first === lead ? ".mr-lead" : "#brief-group-" + i, first.group)}
        />
      ))}
      {groups.length > 5 && (
        <Row
          title="Other readings"
          active={selected === "more"}
          value={groups.slice(5).flat().length}
          onClick={() => jump("#brief-older", "more")}
        />
      )}
      <Row
        title="Reporting"
        value={news.length}
        active={selected === "news"}
        onClick={() => jump(".mr-reporting", "news")}
      />
      <Row title="Calendar" active={selected === "dates"} onClick={() => jump(".mr-calendar", "dates")} />
      {picked && (
        <section className="fs-card" key={picked.key}>
          <small>
            {picked === lead ? "Why it leads" : picked.group} · <Day day={picked.day} />
          </small>
          <strong>
            {picked !== lead
              ? observationTitle(picked)
              : picked.source === "ports"
                ? "Weekly port exports"
                : markets[picked.id][0] + " · " + (picked.period || "weekly")}
          </strong>
          {picked.rarity === 100 ? (
            <p>The largest move in the recent sample.</p>
          ) : picked.rarity != null ? (
            <p>
              This move exceeded <b>{picked.rarity}%</b> of recent moves in size.
            </p>
          ) : (
            <p>
              {picked.label} · {picked.period || "week"} ending <Day day={picked.day} />
            </p>
          )}
          {picked.season && (
            <small>
              <Change value={picked.season.difference} /> vs seasonal median
            </small>
          )}
          {picked.source === "ports" && <PortContext signal={picked} />}
          <Reference source={picked.source} />
        </section>
      )}
      {selected === "news" && (
        <Row
          title="All reporting"
          note={news.length + " stories"}
          onClick={() => change({ briefView: "reports", reports: null, topic: null }, false, "briefing")}
        />
      )}
      <Schedule {...{ view, change, ids }} nextOnly />
    </StudyPanel>
  );
}
export default function Briefing({ view, watch, change, history, reports, active, phone }) {
  const { model, id } = view;
  const filter = ["market", "saved"].includes(view.params.get("brief")) ? view.params.get("brief") : "all";
  const ids = filter === "saved" ? followedMarkets(watch) : filter === "market" ? new Set([id]) : null;
  const qualifies = (k) => !ids || ids.has(k);
  const catalog = Object.values(model.catalog).filter((r) => qualifies(r.id));
  const recent = rankSignals(catalog, model.today);
  const indirect = (r) => ["grid", "ports", "maritime"].includes(r.source);
  const candidates = catalog
    .filter((r) => r.day <= model.today)
    .sort((a, b) => b.day.localeCompare(a.day) || Math.abs(b.change) - Math.abs(a.change));
  const ranked = [...recent, ...candidates.filter((r) => !recent.some((x) => x.key === r.key))];
  // Keep the most relevant recent reading first, then group indirect context below direct measures.
  const lead = (ids && recent.find((r) => !indirect(r))) || recent[0];
  if (ids)
    ranked.sort((a, b) => (a === lead ? -1 : b === lead ? 1 : Number(indirect(a)) - Number(indirect(b))));
  const groups = new Map();
  for (const r of ranked) {
    if (!groups.has(r.group)) groups.set(r.group, []);
    groups.get(r.group).push(r);
  }
  const list = [...groups.values()];
  const news = model.news.filter((n) => n.tags.some(qualifies));
  const coin = [matching(id), ...Object.keys(perps)].find(
    (k) => history?.[k]?.weeks?.length && qualifies(perps[k][2]),
  );
  const week = history?.[coin]?.weeks?.[0];
  const stats = week && replayStats(week);
  function row(r) {
    return (
      <button
        className="mr-item"
        key={r.key}
        data-return={r.key}
        onClick={() => change(route(r.key, view), false, "briefing")}
      >
        <span>
          {observationTitle(r)}
          <small>
            {descriptionOf(r)} · <Day day={r.day} /> · {r.period || "week"}
          </small>
        </span>
        <span>
          <Change value={r.change} />
          <small>{r.label}</small>
        </span>
      </button>
    );
  }
  const visible = list.slice(0, 5);
  const { sheet } = useContext(PanelContext);
  const highlights = sheet
    ? visible
        .map(([first]) => first)
        .filter((r) => r !== lead)
        .slice(0, 2)
    : [];
  return (
    <>
      <div className="mr-row mr-brief-title">
        <div className="mr-title">
          {reports && phone && <ReportingBack {...{ view, change }} compact />}
          <small>{dateLabel(model.today)} · UTC</small>
          <h2 id="mr-heading" tabIndex={-1}>
            {filter === "market" ? markets[id][0] : filter === "saved" ? "Watchlist" : "Market"}{" "}
            {reports ? "reporting" : "briefing"}
          </h2>
        </div>
        <NavigationStrip className="mr-tabs" role="group" aria-label="Briefing scope">
          {[
            ["all", "Global"],
            ["market", markets[id][0]],
            ["saved", "Following"],
          ].map(([k, v]) => (
            <button
              aria-pressed={filter === k}
              key={k}
              onClick={() => change({ brief: k, reports: null, topic: null }, true)}
            >
              {v}
            </button>
          ))}
        </NavigationStrip>
      </div>
      {reports ? (
        <Reporting {...{ news, reports, view, change, phone }} />
      ) : (
        <div className="mr-columns mr-brief">
          <BriefIndex
            key={filter + (filter === "market" ? id : "")}
            groups={list}
            {...{ view, change, lead, news, ids, filter }}
          />
          <section>
            {lead ? (
              <Lead {...{ view, change, active }} r={lead} />
            ) : (
              <p>
                {!ids?.size && filter === "saved"
                  ? "Follow a market to see its updates here."
                  : "No recent changes. Older readings are available below."}
              </p>
            )}
            {highlights.map((r) => (
              <div
                key={r.key}
                className="mr-development"
                id={"brief-group-" + visible.findIndex(([first]) => first === r)}
              >
                {row(r)}
              </div>
            ))}
            <div className="mr-mobile-links">
              {filter === "saved" && (
                <button onClick={() => change({ space: "research", studyMode: "following" })}>
                  Manage →
                </button>
              )}
              <button
                data-return="all-reports"
                onClick={() =>
                  change({ briefView: "reports", reports: null, topic: null }, false, "briefing")
                }
              >
                Reporting ({news.length}) →
              </button>
              <button
                onClick={() => document.querySelector(".mr-calendar")?.scrollIntoView({ block: "start" })}
              >
                Calendar ↓
              </button>
            </div>
            {visible.map((group, index) => {
              const [first, ...others] = group;
              const featured = first === lead || highlights.includes(first);
              if (featured && !others.length) return null;
              return (
                <div
                  className="mr-development"
                  id={featured ? undefined : "brief-group-" + index}
                  key={first.group}
                >
                  {!featured && row(first)}
                  {!!others.length && (
                    <details>
                      <summary>
                        {first.group === "Power" ? (
                          "Regional grid demand"
                        ) : (
                          <>
                            <span className="fm-more">More · </span>
                            {first.group}
                          </>
                        )}{" "}
                        ({others.length})
                      </summary>
                      {others.map(row)}
                    </details>
                  )}
                </div>
              );
            })}
            {list.length > 5 && (
              <details id="brief-older" className="mr-note">
                <summary>All other readings</summary>
                {list.slice(5).flat().map(row)}
              </details>
            )}
            <details className="mr-note">
              <summary>Selection & timing</summary>
              <p>
                Recent changes rank by rarity, size, seasonal difference and freshness. Regional and related
                measures are grouped together. Earlier observations stay available below each group.
              </p>
            </details>
          </section>
          <div>
            <Reporting {...{ news, view, change }} />
            <Schedule
              {...{ view, change, ids }}
              title={
                filter === "all"
                  ? "Global calendar"
                  : filter === "saved"
                    ? "Followed releases"
                    : markets[id][0] + " releases"
              }
            />
            {week && (
              <>
                <h3>Historical replay</h3>
                <button
                  className="mr-week"
                  onClick={() => change({ contract: coin, studyMode: "weekend", weekend: week.fri })}
                >
                  <small>
                    {dateLabel(week.fri)} · {week.symbol}
                  </small>
                  <b>{perps[coin][0]} weekend →</b>
                  <span>
                    {stats.perp != null ? "Perp " + signed(stats.perp, 2) + "%" : "Incomplete"} ·{" "}
                    {stats.future != null ? "Reopen " + signed(stats.future, 2) + "%" : "Awaiting reopen"}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
