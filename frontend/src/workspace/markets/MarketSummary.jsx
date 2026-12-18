import { subject } from "./intelligence.js";
import { memo, useId } from "react";
import {
  Bean,
  Boxes,
  Coffee,
  Droplet,
  Flame,
  Flower2,
  Layers,
  Nut,
  Sprout,
  TreePalm,
  Wheat,
  Zap,
} from "lucide-react";
import boundaries from "./boundaries.json";
import { amount, areas, countryBox, dateLabel, dayNumber, delta, markets, quoteTiming } from "./model.js";
import { sessionPair } from "./chart.js";

const symbols = {
  sugar: [Boxes, "#92baff"],
  coffee: [Coffee, "#e9b08c"],
  cocoa: [Nut, "#e5987f"],
  rice: [Sprout, "#afe3be"],
  wheat: [Wheat, "#f6cc7d"],
  soybeans: [Bean, "#bada8c"],
  palm: [TreePalm, "#88d7bb"],
  cotton: [Flower2, "#d0b2ff"],
  oil: [Droplet, "#aea9ff"],
  gas: [Flame, "#89ceff"],
  copper: [Layers, "#ffa287"],
  lithium: [Zap, "#8edbde"],
};

export function CountryFlag({ code }) {
  return (
    <svg className="mk-country-flag" aria-hidden="true" focusable="false">
      <use href={"/markets/country-flags.svg#" + code} />
    </svg>
  );
}

const pathFor = (polygons) =>
  polygons
    .flat()
    .map((ring) => "M" + ring.join(" ") + "Z")
    .join("");
const land = Object.values(boundaries).map(pathFor).join("");

// Match the main map's focus. Fit the country in the clear part of the header
// and let neighboring coastlines extend across the rest of the card.
export const CountryMap = memo(function CountryMap({ code }) {
  const clip = useId();
  const outline = clip + "-outline";
  const [west, south, east, north] = countryBox(code);
  const scale = Math.cos(((north + south) * Math.PI) / 360);
  const width = (east - west) * scale;
  const height = north - south;
  const pad = Math.max(width, height) * 0.1;
  return (
    <svg
      className="mk-country-map"
      viewBox={[west * scale - pad, -north - pad, width + 2 * pad, height + 2 * pad].join(" ")}
      aria-hidden="true"
      focusable="false"
    >
      <g transform={"scale(" + scale + " -1)"} fillRule="evenodd">
        <path className="mk-neighbors" d={land} vectorEffect="non-scaling-stroke" />
        <clipPath id={clip}>
          <use href={"#" + outline} clipRule="evenodd" />
        </clipPath>
        {/* The globe texture is equirectangular. Its top edge is 90° north. */}
        <g clipPath={`url(#${clip})`}>
          <image
            href="/earth/opening/surface-1280.webp"
            x="-180"
            y="-90"
            width="360"
            height="180"
            transform="scale(1 -1)"
          />
        </g>
        <path
          id={outline}
          d={pathFor(boundaries[code])}
          clipRule="evenodd"
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </svg>
  );
});

export function CommodityMark({ id }) {
  const [Glyph, tint] = symbols[id];
  return (
    <i className="mk-symbol" aria-hidden="true" style={{ "--tint": tint }}>
      <Glyph size={17} strokeWidth={1.9} />
    </i>
  );
}

// The scale is based on reported daily prices, not intraday highs and lows.
export function QuoteRange({ points }) {
  const floor = dayNumber(points.at(-1)?.[0]) - 29;
  return (
    <ClosingRange
      points={points.slice(-30).filter(([day]) => dayNumber(day) >= floor)}
      period="30d"
      label="Last 30 days of daily prices"
    />
  );
}

export function ClosingRange({ points, period, label }) {
  const [last, price] = points.at(-1) ?? [];
  const prices = points.map(([, value]) => value);
  const low = prices.length ? Math.min(...prices) : null;
  const high = prices.length ? Math.max(...prices) : null;
  const marker = !last ? 0 : high === low ? 50 : (100 * (price - low)) / (high - low);
  return (
    <div className="mk-range-stats" aria-label={label} role="group">
      <div>
        <small>{period} low</small>
        <strong>{amount(low)}</strong>
      </div>
      <div>
        <small>{period} high</small>
        <strong>{amount(high)}</strong>
      </div>
      <div className="mk-gauge" aria-hidden="true" style={{ "--level": marker + "%" }}>
        {last && <i />}
      </div>
    </div>
  );
}

export function LatestQuote({ id, query, compact = false, continuous = false }) {
  const [label, benchmark, unit] = markets[id];
  const [, tint] = symbols[id];
  const points = query.data?.points ?? [];
  const [date, price] = points.at(-1) ?? [];
  const prior = points.at(-2)?.[1];
  const freshness = quoteTiming(query);
  return (
    <section className="mk-quote" aria-label={label + " futures quote"} style={{ "--tint": tint }}>
      {!compact && (
        <h2 title={benchmark}>
          <CommodityMark id={id} />
          <span>{benchmark}</span>
          <small>{query.data?.symbol}</small>
        </h2>
      )}
      <div className="mk-quote-body">
        <div className="mk-quote-price">
          <strong>
            {amount(price)} {date && <span>{unit}</span>}
          </strong>
          {prior != null && (
            <div className="mk-move" title={"Prior close · " + amount(prior) + " " + unit}>
              <span className={"mk-badge" + (price === prior ? "" : price > prior ? " mk-up" : " mk-down")}>
                {delta(price, prior)}
              </span>
              <span className="mk-prior">{compact ? "1D" : "vs prior close"}</span>
            </div>
          )}
        </div>
        <small className="mk-latest">
          {continuous && <>Continuous futures · </>}
          {date
            ? dateLabel(date) + " · " + freshness
            : query.isFetching
              ? "Checking price…"
              : "Price unavailable"}
        </small>
      </div>
      {!compact && <QuoteRange points={points} />}
    </section>
  );
}

// The measurement belongs to the displayed pass. Keep the report's finding
// tied to its original date when the user changes imagery or time.
export function Evidence({ view, water, compact = false }) {
  const { event, layer, day } = view;
  const radar = layer === "radar";
  const measured = radar && Number.isFinite(water);
  const caveat =
    event.id === "sylhet"
      ? "Seasonal flooding alone cannot establish crop loss."
      : "Flooded paddies can be part of normal cultivation.";
  if (measured)
    return (
      <div className="mk-evidence">
        <span>
          <strong>{water.toFixed(1)}% open water</strong>
          {(compact || day !== event.day) && " · " + dateLabel(day, false)}
        </span>
        <small>{caveat}</small>
      </div>
    );
  if (compact) return radar ? <small>{dateLabel(day)} · NISAR pass</small> : null;
  return (
    <p className="mk-account">
      {radar && day !== event.day && "Event record · "}
      {event.detail}
    </p>
  );
}

const sessionDates = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

// This row replaces the panel's essential context when it is collapsed.
export function MarketSummary({ view, water, query, expanded, onToggle, buttonRef }) {
  const { id, event, code, panel, layer } = view;
  const { series, share, sourceFor } = view.production;
  const comparison = event && sessionPair(query.data?.points ?? [], event.day);
  const title = event
    ? event.title + " · " + event.place
    : code
      ? areas[code].name
      : panel === "events"
        ? view.allEvents
          ? "All events"
          : markets[id][0] + " events"
        : "World production";
  return (
    <div className="mk-summary">
      {code && !view.lens && <CountryMap code={code} />}
      <div>
        {view.desk ? (
          <>
            <strong className="mk-summary-title">{view.panelTitle}</strong>
            <small>
              {view.node?.name === view.panelTitle
                ? view.node.day || markets[id][0]
                : view.node?.name || markets[id][0]}{" "}
              · {view.extra?.hint || "Markets"}
            </small>
          </>
        ) : view.lens ? (
          <>
            <strong className="mk-summary-title">{subject(view)[0]}</strong>
            <small>{subject(view)[1]}</small>
          </>
        ) : event || code || panel === "events" ? (
          <>
            <strong className="mk-summary-title">
              {code && <CountryFlag code={code} />}
              {title}
            </strong>
            {event && <Evidence view={view} water={water} compact />}
            {event && !expanded && layer !== "radar" && (
              <small>
                {comparison ? (
                  <>
                    {sessionDates.formatRange(new Date(comparison[0][0]), new Date(comparison[1][0]))}
                    {" · "}
                    {delta(comparison[1][1], comparison[0][1])} next session
                  </>
                ) : (
                  dateLabel(event.day)
                )}
              </small>
            )}
            {code && (
              <small>
                {series[id][code] ? (
                  <>
                    <strong>{share(id, code)}</strong> of world output · {sourceFor(id)[2]}
                  </>
                ) : (
                  "No production figure"
                )}
              </small>
            )}
          </>
        ) : (
          <LatestQuote id={id} query={query} compact />
        )}
      </div>
      <button
        ref={buttonRef}
        className="mk-details"
        aria-expanded={expanded}
        aria-controls="workspace-panel"
        onClick={onToggle}
      >
        {expanded
          ? "Done"
          : event || code || view.lens || view.desk
            ? "Details"
            : panel === "events"
              ? "Event list"
              : "Explore"}
      </button>
    </div>
  );
}

// Sampled from NASA GIBS v1.3 color maps at evenly spaced palette indices.
// IMERG uses a logarithmic rain-rate scale. See docs/markets.md for sources.
const scales = {
  rain: [
    "0.1",
    "GPM · mm/h",
    "53+",
    "#00764e,#00991a,#3dbd00,#b8e100,#ffb006,#ff532a,#f30000,#a20000,#330000",
  ],
  moisture: [
    "0",
    "SMAP · m³/m³",
    "0.70+",
    "#ffa200,#ffec00,#88c300,#009832,#00f9f3,#005fff,#0000c9,#060664,#505050",
  ],
  heat: [
    "−73",
    "MODIS · °C",
    "77+",
    "#c900ff,#4d00ff,#0042ff,#00e0ff,#5fff23,#d3ff00,#ffc700,#ff6700,#ff0100",
  ],
};

export function MapKey({ layer }) {
  if (!scales[layer]) return null;
  const [min, units, max, colors] = scales[layer];
  return (
    <>
      <div className="mk-gradient" style={{ background: "linear-gradient(to right," + colors + ")" }} />
      <div className="mk-key">
        <span>{min}</span>
        <span>{units}</span>
        <span>{max}</span>
      </div>
    </>
  );
}
