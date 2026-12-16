import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { assetUrl } from "../../services/api.js";
import frames from "./frames.json";
import weather from "./weather.json";
import {
  amount,
  areas,
  dateLabel,
  compactOutput,
  delta,
  eventCommodity,
  eventsFor,
  fraction,
  layers,
  markets,
  producers,
  series,
  share,
  sourceFor,
} from "./model.js";

import { sessionPair } from "./chart.js";
import { CountryFlag, CountryMap, Evidence, LatestQuote, QuoteRange } from "./MarketSummary.jsx";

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

function Production({ id, code, compact }) {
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
          <small>{amount(value)} {unit} · {year}</small>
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
    ? "https://planetarycomputer.microsoft.com/api/stac/v1/collections/" + satellite + "/items/" + frame.items[day]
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
        <div className="mk-block mk-session mk-session-pending" role="status">
          <h3>Next session</h3>
          <small>Checking prices…</small>
        </div>
      )}
      {pair && (
        <div className="mk-block mk-session">
          <h3>
            {markets[id][0]} · Next session{" "}
            <b className={pair[1][1] === pair[0][1] ? "" : pair[1][1] > pair[0][1] ? "mk-up" : "mk-down"}>
              {delta(pair[1][1], pair[0][1])}
            </b>
          </h3>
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
          <small>Prices have many drivers. Timing alone cannot establish cause.</small>
        </div>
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
      <div className="mk-block">
        <h3>On the map {layer !== "radar" && <small>{dateLabel(day, false)}</small>}</h3>
        <p>{layers[layer][1]}</p>
        {layer === "radar" ? (
          <Link to={passLink}>Inspect radar pass{day !== e.day && " · " + dateLabel(day, false)} →</Link>
        ) : (
          <Source href={source}>{satellite ? "Scene metadata" : "NASA Worldview"}</Source>
        )}
      </div>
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

export default function MarketPanel({
  compact,
  view,
  query,
  change,
  open,
  locate,
  water,
  highlight,
  onHighlight,
  cluster,
  clearCluster,
}) {
  const { id, event, code, panel } = view;
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(6);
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
  const normalize = (text) =>
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const matches = Object.keys(areas)
    .filter((c) => normalize(c + " " + areas[c].name).includes(normalize(search)))
    .sort((a, b) => areas[a].name.localeCompare(areas[b].name));
  const marketSource = query.data?.symbol.endsWith("0")
    ? "https://finance.sina.com.cn/futures/quotes/" + query.data.symbol + ".shtml"
    : "https://finance.yahoo.com/quote/" + query.data?.symbol + "%3DF/";
  const when = query.data?.asOf;
  return (
    <>
      <div className="mk-sections segmented" role="group" aria-label="Explore markets">
        {[
          ["overview", "Overview"],
          ["locations", "Location"],
          ["events", "Events"],
        ].map(([k, title]) => (
          <button
            key={k}
            aria-pressed={k === (event ? "events" : code ? "locations" : panel)}
            onClick={() =>
              change({
                browse: k,
                country: null,
                scope: k === "events" && view.allEvents ? "all" : null,
                ...(event && { event: null, date: null, layer: null }),
              })
            }
          >
            {event && k === "events" && <ArrowLeft size={13} aria-hidden="true" />}
            {title}
          </button>
        ))}
      </div>
      <div className="sidebar-scroll mk-content" key={event?.id || code || panel + id + Boolean(cluster)}>
        {event ? (
          <EventDetail
            compact={compact}
            view={view}
            water={water}
            points={points}
            change={change}
            open={open}
            loading={query.isFetching}
          />
        ) : code ? (
          <>
            <button className="mk-back" onClick={() => change({ country: null, browse: "locations" })}>
              <ArrowLeft size={15} /> All locations
            </button>
            <Production code={code} id={id} compact={compact} />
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
                <small>{sourceFor(k)[2]}</small>
                <span>{share(k, code)}</span>
              </button>
            ))}
            {!outputs.length && <small>No reported figures for these commodities.</small>}
            {related.length > 0 && (
              <>
                <h3>Events here</h3>
                <EventRows list={related} open={open} id={id} all />
              </>
            )}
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
              placeholder="Find a country"
              aria-label="Find a country"
              onChange={(e) => setSearch(e.target.value)}
            />
            <small>
              {crop} · share of world output · {year}
            </small>
            {matches.length === 0 && <p>No matching country.</p>}
            {matches.map((c) => (
              <button className="mk-row" key={c} onClick={() => locate(c)}>
                <span className="mk-country-name">
                  <CountryFlag code={c} />
                  {areas[c].name}
                </span>
                <span>{series[id][c] ? share(id, c) : "—"}</span>
              </button>
            ))}
          </>
        ) : (
          <>
            {compact ? <QuoteRange points={points} /> : <LatestQuote id={id} query={query} />}
            <h3>Replay an event</h3>
            <EventRows list={related} open={open} />
            <h3>Top producers</h3>
            <small>
              {crop} · world share · {year}
            </small>
            {ranked.slice(0, limit).map((c, index) => (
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
            {ranked.length > 6 && (
              <button className="mk-back" onClick={() => setLimit(limit === 6 ? ranked.length : 6)}>
                {limit === 6 ? "View all " + ranked.length : "Show fewer"}
              </button>
            )}
            <p>
              <Source href={source}>{name}</Source> · National totals. Larger dots mark larger shares.
            </p>
          </>
        )}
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
                Retrieved {new Date(query.data.fetched).toLocaleString()}. A day without trading uses the last
                available session within seven days.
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
