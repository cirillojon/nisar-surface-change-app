import { NavigationStrip } from "./MobileControls.jsx";
import { MeasurePanel, FeedStatus } from "./MeasurePanel.jsx";
import { lazy, Suspense, useState, useRef, useLayoutEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { assetUrl } from "../../services/api.js";
import frames from "./frames.json";
import weather from "./weather.json";
import macro from "./economics.json";
import {
  amount,
  areas,
  dateLabel,
  compactOutput,
  eventCommodity,
  eventsFor,
  layers,
  markets,
  regionalLayer,
} from "./model.js";

import { lensPatch, marketSearch, sortLocations } from "./intelligence.js";
import { Context, LensPanel, LocalReading } from "./SupplyPanel.jsx";
import { EventStudy, Headline } from "./EventStudy.jsx";
import { sessionPair } from "./chart.js";
import { CountryFlag, CountryMap, Evidence, LatestQuote, QuoteRange } from "./MarketSummary.jsx";

const DeskPanel = lazy(() => import("./DeskPanel.jsx"));

function Source({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children} <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}

function EventThumbnail({ event }) {
  const { id, layer, day } = event;
  const url =
    layer === "radar"
      ? assetUrl("/api/scenes/" + frames[id][layer].items[day])
      : "/markets/" + id + "-" + layer + "-" + day + ".webp";
  return (
    <img
      src={url}
      width="52"
      height="38"
      alt=""
      loading="lazy"
      decoding="async"
      onError={(e) => (e.currentTarget.hidden = true)}
    />
  );
}

function EventRows({ list, open, id, all, highlight, onHighlight }) {
  return list.map((e) => (
    <button
      key={e.id}
      className="mk-row mk-event-row"
      onClick={() => open(e)}
      data-linked={highlight === e.id}
      onFocus={() => onHighlight?.(e.id)}
      onBlur={() => onHighlight?.(null)}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") onHighlight?.(e.id);
      }}
      onPointerLeave={() => onHighlight?.(null)}
    >
      <EventThumbnail event={e} />
      <span>
        {e.title}
        <small>
          {e.place} · {dateLabel(e.day)}
        </small>
        {id && (all || !e.goods.includes(id)) && (
          <small className="mk-switch-to">
            {markets[eventCommodity(e, id)][0]}
            {!e.goods.includes(id) && (
              <>
                <span className="visually-hidden"> · Changes commodity</span>
                <ArrowUpRight size={13} />
              </>
            )}
          </small>
        )}
      </span>
      <ChevronRight size={15} />
    </button>
  ));
}

function Production({ id, code, compact, production }) {
  const { series, share, sourceFor } = production;
  const [name, href, year, unit] = sourceFor(id);
  const value = series[id][code];
  return (
    <div className="mk-meta">
      {!compact && (
        <div className="mk-country">
          <CountryMap code={code} />
          <h2>
            <CountryFlag code={code} />
            {areas[code].name}
          </h2>
          <div className="mk-stat">
            <strong>{value ? share(id, code) : "—"}</strong> of world output
          </div>
        </div>
      )}
      {value ? (
        <details className="mk-total">
          <summary>
            <span>{markets[id][3]}</span>
            <strong>{compactOutput(value) + " " + (unit === "t" ? "tonnes" : unit)}</strong>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <small>
            {amount(value)} {unit} · {year}
          </small>
        </details>
      ) : (
        <div className="mk-total">
          <span>{markets[id][3]}</span>
          <strong>No production figure</strong>
        </div>
      )}
      <Source href={href}>
        {name} · {year}
      </Source>
      <small className="fs-vintage">
        {regionalLayer(id) === "Crop area · 2020"
          ? "2020 crop area on map · " + year + " national output"
          : id === "oil"
            ? "Oil field locations · " + year + " national output"
            : markets[id][3] + " · " + year + " national output"}
      </small>
    </div>
  );
}

function EventDetail({ view, points, change, open, loading, water, compact }) {
  const { id, event: e, day, layer, frame } = view;
  const w = weather[e.id]?.[day];
  const pair = sessionPair(points, e.day);
  const passLink = layer === "radar" ? e.source.split("&date=")[0] + "&date=" + day : null;
  const satellite = { s1: "sentinel-1-rtc", s2: "sentinel-2-l2a", landsat: "landsat-c2-l2" }[layer];
  const source = satellite
    ? "https://planetarycomputer.microsoft.com/api/stac/v1/collections/" +
      satellite +
      "/items/" +
      frame.items[day]
    : "https://worldview.earthdata.nasa.gov/?v=" +
      frame.box.join(",") +
      "&t=" +
      day +
      "&l=" +
      frame.items[day].split(",").reverse().join(",");
  const signed = (n) => (n > 0 ? "+" : "") + n;
  return (
    <>
      {!compact && <h2>{e.title}</h2>}
      <small>
        {compact ? "Event" : e.place} · {dateLabel(e.day)}
      </small>
      {!(compact && layer === "radar" && Number.isFinite(water)) && <Evidence view={view} water={water} />}

      {e.id === "mekong" && layer === "radar" && Number.isFinite(water) && day === e.day && (
        <p>Up from 0.1% on Jul 25. The US rice contract can diverge from local prices.</p>
      )}
      {e.source.startsWith("/")
        ? passLink !== e.source && <Link to={e.source}>Event record · {dateLabel(e.day, false)} →</Link>
        : e.id !== "cane-fires" && <Source href={e.source}>Event source</Source>}
      <div className="mk-block">
        <h3>On the map {layer !== "radar" && <small>{dateLabel(day, false)}</small>}</h3>
        <p>{layers[layer][1]}</p>
        {layer === "radar" ? (
          <Link to={passLink}>Inspect radar pass{day !== e.day && " · " + dateLabel(day, false)} →</Link>
        ) : (
          <Source href={source}>{satellite ? "Scene metadata" : "NASA Worldview"}</Source>
        )}
      </div>
      {e.goods.length > 1 && (
        <div className="mk-links">
          {e.goods.map((key) => (
            <button
              key={key}
              className="btn btn-secondary"
              aria-pressed={key === id}
              onClick={() => change({ commodity: key })}
            >
              {markets[key][0]}
            </button>
          ))}
        </div>
      )}
      {loading && points.length === 0 && (
        <div className="mk-block mk-session-pending" role="status">
          <h3>Next session</h3>
          <small>Checking prices…</small>
        </div>
      )}
      <EventStudy view={view} points={points} change={change} open={open}>
        {pair && (
          <div className="mk-pair">
            {pair.map(([d, v]) => (
              <button
                key={d}
                aria-pressed={day === d}
                onClick={() => open(e, d)}
                disabled={!view.days.includes(d)}
                title={view.days.includes(d) ? "Show observation" : "Price only"}
              >
                <small>
                  {dateLabel(d, false)}
                  {!view.days.includes(d) && <em>Price only</em>}
                </small>
                {amount(v)} <span>{markets[id][2]}</span>
              </button>
            ))}
          </div>
        )}
      </EventStudy>
      {e.iso.length === 1 && (
        <button className="mk-row mi-trade-next" onClick={() => change(lensPatch("trade", e.iso[0]))}>
          <span>
            {areas[e.iso[0]].name} trade partners<small>{view.product.year} · UN Comtrade</small>
          </span>
          <ChevronRight size={16} />
        </button>
      )}
      {e.id === "cane-fires" && (
        <details className="mk-block">
          <summary>Reports around the fires</summary>
          <p>
            <Source href="https://cast.conab.gov.br/post/2024-08-22_2_lev_cana/">
              Aug 22 · Conab crop outlook
            </Source>
          </p>
          <p>
            <Source href="https://www.infomoney.com.br/mercados/acucar-bruto-dispara-35-em-ny-apos-incendios-em-canaviais-no-brasil/">
              Aug 26 · Reuters market report
            </Source>
          </p>
          <p>
            <Source href={e.source}>Aug 27 · IPAM hotspot analysis</Source>
          </p>
        </details>
      )}
      {w && (
        <details className="mk-block">
          <summary>Weather</summary>
          <small>{dateLabel(day)}</small>
          <div className="mk-weather">
            <span>Rainfall</span>
            <span>{w[0]} mm</span>
            <span>{signed(w[1])} mm</span>
            <span>Air temp.</span>
            <span>{w[2]} °C</span>
            <span>{signed(w[3])} °C</span>
          </div>
          <small>
            Difference from the 2012–21 mean for this day at the event center.{" "}
            <Source href="https://power.larc.nasa.gov/">NASA POWER</Source>
          </small>
        </details>
      )}
      <div className="mk-block">
        {e.iso.map((key) => (
          <button
            className="mk-row"
            key={key}
            onClick={() => change({ country: key, event: null, browse: null, layer: null, date: null })}
          >
            {areas[key].name} production <ChevronRight size={16} />
          </button>
        ))}
      </div>
    </>
  );
}

const locationOrders = {
  outputDesc: "Top producers",
  outputAsc: "Lowest output",
  az: "A–Z",
  za: "Z–A",
  gdpDesc: "Highest GDP",
  gdpAsc: "Lowest GDP",
};
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumSignificantDigits: 3,
});

export default function MarketPanel({
  watch,
  compact,
  view,
  query,
  change,
  open,
  locate,
  explore,
  water,
  highlight,
  onHighlight,
  cluster,
  clearCluster,
  actions,
}) {
  const { id, event, code, panel } = view;
  const { fraction, series, producers, share, sourceFor } = view.production;
  const search = view.q;
  const list = useRef(null);
  const origin = useRef(null);
  const locations = !view.lens && !event && !code && panel === "locations";
  useLayoutEffect(() => {
    if (!locations || !origin.current || !list.current) return;
    const { position, key } = origin.current;
    list.current.scrollTop = position;
    list.current.querySelector('[data-location="' + key + '"]')?.focus({ preventScroll: true });
    origin.current = null;
  }, [locations]);
  const back = () =>
    change({
      country: null,
      browse: "locations",
      q: origin.current?.q,
      commodity: origin.current?.id || id,
    });
  const [order, setOrder] = useState("outputDesc");
  const gdp = view.records?.economics?.gdpUsd ?? macro.gdpUsd;
  const byGdp = order.startsWith("gdp");
  const values = byGdp ? gdp.values : series[id];
  const points = query.data?.points || [];
  const [last] = points.at(-1) || [];
  const [name, source, year] = sourceFor(id);
  const [, benchmark, unit, crop] = markets[id];
  const ranked = producers(id);
  const related = eventsFor(view);
  const outputs = code
    ? Object.keys(markets)
        .filter((k) => series[k][code])
        .sort((a, b) => fraction(b, code) - fraction(a, code))
    : [];
  const { matches, products, combinations, related: hits, suggestions } = marketSearch(search, id);
  const marketSource = query.data?.symbol.endsWith("0")
    ? "https://finance.sina.com.cn/futures/quotes/" + query.data.symbol + ".shtml"
    : "https://finance.yahoo.com/quote/" + query.data?.symbol + "%3DF/";
  const when = query.data?.asOf;

  const choose = (name) => change({ ...lensPatch(null), desk: name === "world" ? null : name });
  if (view.desk)
    return (
      <>
        {!actions && (
          <button className="mk-back md-overview" onClick={() => change(lensPatch(null))}>
            <ArrowLeft size={15} /> Map overview
          </button>
        )}
        <Suspense fallback={<div className="sidebar-scroll mk-content" aria-busy="true" />}>
          <DeskPanel
            {...{
              view,
              points,
              change,
              open,
              locate,
              explore,
              onHighlight,
              watch,
              compact,
              choose,
              actions,
            }}
          />
        </Suspense>
      </>
    );
  return (
    <>
      <NavigationStrip className="mk-sections segmented" role="group" aria-label="Explore markets">
        {[
          ["overview", "Overview"],
          ["locations", "Location"],
          ["events", "Events"],
        ].map(([k, title]) => (
          <button
            key={k}
            aria-pressed={k === (event ? "events" : code ? "locations" : panel)}
            onClick={() =>
              k === "locations" && code
                ? back()
                : change({
                    browse: k,
                    country: null,
                    scope: k === "events" && view.allEvents ? "all" : null,
                    ...(event && { event: null, date: null, layer: null }),
                  })
            }
          >
            {title}
          </button>
        ))}
      </NavigationStrip>
      <div
        className="sidebar-scroll mk-content"
        ref={list}
        onClickCapture={(e) => {
          const key = e.target.closest("[data-location]")?.dataset.location;
          if (locations && key)
            origin.current = { key, position: e.currentTarget.scrollTop, q: search, id };
        }}
        key={
          event?.id ||
          (view.lens
            ? id + view.lens + (code || view.node?.key || "")
            : code || panel + id + Boolean(cluster))
        }
      >
        {event ? (
          <>
            <button
              className="mk-back"
              onClick={() => change({ ...lensPatch("events"), scope: view.allEvents ? "all" : null })}
            >
              <ArrowLeft size={15} /> All events
            </button>
            <EventDetail
              compact={compact}
              view={view}
              water={water}
              points={points}
              change={change}
              open={open}
              loading={query.isFetching}
            />
          </>
        ) : view.extra ? (
          <MeasurePanel {...{ view, points, change, explore, highlight, onHighlight, open, locate }} />
        ) : view.lens ? (
          <LensPanel {...{ view, change, open, locate, explore, highlight, onHighlight }} />
        ) : code ? (
          <>
            <button className="mk-back" onClick={back}>
              <ArrowLeft size={15} /> All locations
            </button>
            <Production production={view.production} code={code} id={id} compact={compact} />
            <LocalReading view={view} explore={explore} />
            {related.length > 0 && (
              <>
                <h3>Events here</h3>
                <EventRows
                  list={related}
                  open={open}
                  id={id}
                  all
                  highlight={highlight}
                  onHighlight={onHighlight}
                />
              </>
            )}
            {outputs.length > 0 && (
              <details className="mk-block fs-other">
                <summary>
                  Other output <small>· {outputs.length} markets</small>
                </summary>
                <h3>Share of world output</h3>
                {outputs.map((k) => (
                  <button
                    key={k}
                    className="mk-row mk-output"
                    style={{ "--share": 100 * fraction(k, code) + "%" }}
                    aria-pressed={id === k}
                    onClick={() => change({ commodity: k, date: null })}
                  >
                    <span>{markets[k][0]}</span>
                    <i className="mk-share-track" aria-hidden="true" />
                    <small>{sourceFor(k)[2]}</small>
                    <span>{share(k, code)}</span>
                  </button>
                ))}
              </details>
            )}
            {!outputs.length && <small>No reported figures for these commodities.</small>}
            <details className="mk-block mi-country" key={id}>
              <summary>Supply, trade & conditions</summary>
              <Context {...{ view, open, change, explore }} />
            </details>
          </>
        ) : panel === "events" ? (
          <>
            {cluster ? (
              <button className="mk-back" onClick={clearCluster}>
                <ArrowLeft size={15} /> Back to events
              </button>
            ) : (
              <div className="mk-scope">
                <button
                  className="mk-back"
                  aria-pressed={view.allEvents}
                  onClick={() => change({ scope: view.allEvents ? null : "all" })}
                >
                  All commodities
                </button>
              </div>
            )}
            <EventRows
              list={cluster || related}
              open={open}
              id={id}
              all={view.allEvents}
              highlight={highlight}
              onHighlight={onHighlight}
            />
          </>
        ) : panel === "locations" ? (
          <>
            <input
              className="mk-filter"
              type="search"
              value={search}
              placeholder="Country, commodity or event"
              aria-label="Find a country"
              onChange={(e) => change({ q: e.target.value.slice(0, 100) }, true)}
            />
            {products.map((key) => (
              <button
                key={key}
                className="mk-row"
                onClick={() => explore({ commodity: key, country: null, browse: null, date: null })}
              >
                {markets[key][0]}
                <small>Market</small>
              </button>
            ))}
            {combinations.map(([key, c]) => (
              <button
                key={key + c}
                data-location={key + c}
                className="mk-row"
                onClick={() => locate(c, key)}
              >
                <span className="mk-country-name">
                  <CountryFlag code={c} />
                  {markets[key][0]} in {areas[c].name}
                </span>
                <small>{series[key][c] ? share(key, c) : "Explore"}</small>
              </button>
            ))}
            {matches.length > 0 && (
              <div className="mk-location-order">
                <small>
                  {byGdp ? (
                    <a
                      href="https://data.worldbank.org/indicator/NY.GDP.MKTP.CD"
                      target="_blank"
                      rel="noreferrer"
                      title="World Bank · GDP in current US dollars"
                    >
                      GDP · USD · {gdp.year}
                    </a>
                  ) : (
                    <span title={crop + " · share of world output"}>World share · {year}</span>
                  )}
                </small>
                <label className="md-switch">
                  {locationOrders[order]} <ChevronDown size={14} strokeWidth={1.6} aria-hidden="true" />
                  <select
                    aria-label="Sort locations"
                    value={order}
                    onChange={(e) => setOrder(e.target.value)}
                  >
                    {Object.entries(locationOrders).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {!matches.length && !combinations.length && !products.length && !hits.length && (
              <>
                <p>No matching country. Try a market or event.</p>
                {suggestions.map((key) => (
                  <button className="mk-row" key={key} onClick={() => locate(producers(key)[0], key)}>
                    {markets[key][0]} in {areas[producers(key)[0]].name}
                    <ChevronRight size={15} />
                  </button>
                ))}
              </>
            )}
            {sortLocations(matches, order, values).map((c) => (
              <button className="mk-row" key={c} data-location={c} onClick={() => locate(c)}>
                <span className="mk-country-name">
                  <CountryFlag code={c} />
                  {areas[c].name}
                </span>
                <span>
                  {values[c] == null
                    ? "—"
                    : byGdp
                      ? dollars.format(values[c])
                      : values[c] === 0
                        ? "0%"
                        : share(id, c)}
                </span>
              </button>
            ))}
            {hits.length > 0 && (
              <>
                <h3>Events</h3>
                <EventRows list={hits} open={open} id={id} all />
              </>
            )}
          </>
        ) : (
          <>
            <div className="fs-section">
              <h3>Top producers</h3>
              <button
                className="mk-back"
                onClick={() => {
                  setOrder("outputDesc");
                  change({ browse: "locations" });
                }}
              >
                All {ranked.length} <ChevronRight size={14} />
              </button>
            </div>
            {ranked.slice(0, 3).map((c, index) => (
              <button
                key={c}
                className="mk-row mk-rank"
                data-linked={highlight === c}
                onFocus={() => onHighlight(c)}
                onBlur={() => onHighlight(null)}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") onHighlight(c);
                }}
                onPointerLeave={() => onHighlight(null)}
                onClick={() => locate(c)}
              >
                <span className="mk-position" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="mk-country-name">
                  <CountryFlag code={c} />
                  {areas[c].name}
                </span>
                <span className="mk-meter" aria-hidden="true">
                  <i style={{ width: (100 * fraction(id, c)) / fraction(id, ranked[0]) + "%" }} />
                </span>
                <span>{share(id, c)}</span>
              </button>
            ))}

            <small>
              <Source href={source}>{name}</Source> · {crop} · world share
            </small>
            {compact ? <QuoteRange points={points} /> : <LatestQuote id={id} query={query} />}
            <Headline {...{ view, points, open, explore }} />
            {id === "soybeans" && (
              <button
                className="mk-row md-direct"
                onClick={() => change({ ...lensPatch(null), desk: "explore", focus: "journey" })}
              >
                <span>
                  Field to port<small>Follow the soybean supply chain</small>
                </span>
                <ChevronRight size={15} />
              </button>
            )}
            <Context {...{ view, open, explore, change }} />
            {!!related.length && (
              <>
                <div className="fs-section">
                  <h3>Satellite events</h3>
                  <button className="mk-back" onClick={() => change({ browse: "events", scope: null })}>
                    All {related.length} <ChevronRight size={14} />
                  </button>
                </div>
                <EventRows
                  list={related.slice(0, 1)}
                  open={open}
                  highlight={highlight}
                  onHighlight={onHighlight}
                />
              </>
            )}
            <button className="mk-row" onClick={() => change({ ...lensPatch(null), desk: "explore" })}>
              Themes & facilities <ChevronRight size={15} />
            </button>
            <button
              className="mk-row"
              onClick={() => change({ ...lensPatch(null), space: "research", studyMode: "price" })}
            >
              {benchmark} research <ChevronRight size={15} />
            </button>
          </>
        )}
        <FeedStatus view={view} />
        <details className="mk-block">
          <summary>Price source & timing</summary>
          <p>
            {benchmark} futures · {unit}. Contracts roll over. Prices can diverge from local sales.
          </p>
          {last ? (
            <>
              <p>
                <Source href={marketSource}>
                  {when ? "Yahoo Finance" : "Sina Finance"} · {query.data.symbol}
                  {when ? "=F" : ""}
                </Source>
              </p>
              <p>
                {amount(points.at(-1)[1])} {unit} ·{" "}
                {query.data.cached || query.isError
                  ? "Saved quote"
                  : when
                    ? "Latest quote · may be delayed"
                    : "Daily close"}{" "}
                · {dateLabel(last)} {when && new Date(when).toISOString().slice(11, 16) + " UTC"}
              </p>
              <small>
                Retrieved {new Date(query.data.fetched).toLocaleString()}. A day without trading uses the
                last available session within seven days.
              </small>
            </>
          ) : (
            <p>Price history unavailable.</p>
          )}
          <button className="mk-back" onClick={() => query.refetch()} disabled={query.isFetching}>
            {query.isFetching ? "Checking…" : "Refresh price"}
          </button>
        </details>
      </div>
    </>
  );
}
