import { observationPrices } from "./research.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChartLine, ChevronDown, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { amount, dateLabel, dayNumber, delta, events, markets, priceOn } from "./model.js";
import { chartGeometry, nearestIndex, sessionPair } from "./chart.js";

const ranges = { "1M": 31, "1Y": 365, All: Infinity };
const at = (percent) => ({ left: percent + "%" });
const pointer = (e) => {
  const box = e.currentTarget.getBoundingClientRect();
  return ((e.clientX - box.left) / box.width) * 100;
};

function Plot({ graph, dates, selected, observation, event, onPick, current, inspect }) {
  const { visible, levels, x, y, line, gaps, area } = graph;
  const [hover, setHover] = useState(null);
  const prices = useMemo(() => visible.map(([d]) => x(d)), [visible, x]);
  const stops = useMemo(() => dates.map(x), [dates, x]);
  const preview = hover != null && visible[hover];
  const pick = (e) => {
    const nearest = dates[nearestIndex(stops, pointer(e))];
    if (nearest && nearest !== selected) onPick(nearest);
  };
  return (
    <div
      className={"mk-plot" + (!visible.length ? " mk-empty-plot" : "")}
      onPointerLeave={() => setHover(null)}
    >
      {levels.map((v) => (
        <div className="mk-level" key={v} style={{ top: y(v) + "%" }}>
          <span>{amount(v)}</span>
        </div>
      ))}
      <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="mk-fill" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".17" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {area && <path d={area} stroke="none" fill="url(#mk-fill)" />}
        <path d={gaps} vectorEffect="non-scaling-stroke" strokeDasharray="3 3" opacity=".62" />
        <path d={line} vectorEffect="non-scaling-stroke" />
      </svg>
      {!event && current && <i className="mk-price-guide" style={{ top: y(current[1]) + "%" }} />}
      {event && <i className="mk-event-line" style={at(x(event.day))} />}
      {event && !inspect && dates.map((d) => <i className="mk-tick" key={d} style={at(x(d))} />)}
      {preview && (
        <div className="mk-preview" style={at(prices[hover])}>
          <span
            style={{
              transform: "translateX(-" + prices[hover] + "%)",
              ...(y(preview[1]) < 50 ? { top: "auto", bottom: 0 } : {}),
            }}
          >
            {dateLabel(preview[0])} · {amount(preview[1])}
          </span>
          <b style={{ top: y(preview[1]) + "%" }} />
        </div>
      )}
      {selected && (event || selected !== visible.at(-1)?.[0]) && (
        <i className="mk-hair" data-observation={observation} style={at(x(observation || selected))} />
      )}
      {current && (
        <i
          className="mk-price-dot"
          data-quote={current[0]}
          style={{ ...at(x(current[0])), top: y(current[1]) + "%" }}
        />
      )}
      {dates.length > 1 && (
        <input
          type="range"
          min="0"
          max={dates.length - 1}
          value={Math.max(0, dates.indexOf(selected))}
          aria-label={event && !inspect ? "Observation date" : "Price date"}
          aria-describedby="market-quote-at-date"
          aria-valuetext={selected ? dateLabel(selected) : "No recent quote"}
          onChange={(e) => onPick(dates[Number(e.target.value)])}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            setHover(null);
            e.preventDefault();
            e.currentTarget.focus({ preventScroll: true });
            e.currentTarget.setPointerCapture(e.pointerId);
            pick(e);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e);
            else if (e.pointerType === "mouse" && prices.length) setHover(nearestIndex(prices, pointer(e)));
          }}
        />
      )}
    </div>
  );
}

// Event buttons live below the scrub surface, so dragging past an event
// can't launch it. A narrow plot can stagger adjacent targets.
function Axis({ graph, end, event, markers, onOpen }) {
  const { start, x } = graph;
  const band = useRef(null);
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    if (!band.current || markers.length < 2) return;
    const node = band.current;
    const measure = () => {
      if (node.clientWidth) setSize((node.firstElementChild.offsetWidth / node.clientWidth) * 100);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(node.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, [markers.length]);
  const stagger = markers.findIndex((e, i) => i && x(e.day) - x(markers[i - 1].day) < size);
  return (
    <div className="mk-axis">
      {event ? (
        <div className="mk-event-at" style={{ "--event-x": x(event.day) + "%" }}>
          <span>Event · {dateLabel(event.day, false)}</span>
        </div>
      ) : (
        markers.length > 0 && (
          <div ref={band} className="mk-flags" data-stagger={stagger >= 0}>
            {markers.map((e, i) => {
              const label = (e.report ? "Inspect " : "Replay ") + e.title + " · " + dateLabel(e.day);
              return (
                <button
                  className="mk-flag"
                  data-second={i === stagger}
                  key={e.id}
                  aria-label={label}
                  style={at(x(e.day))}
                  onClick={() => onOpen(e)}
                >
                  <span style={{ transform: "translateX(-" + x(e.day) + "%)" }}>
                    {e.title} · {dateLabel(e.day)}
                  </span>
                </button>
              );
            })}
          </div>
        )
      )}
      <div className="mk-extents">
        <span>{dateLabel(start)}</span>
        <span>{dateLabel(end)}</span>
      </div>
    </div>
  );
}

function Playback({ days, index, onPick, playing, setPlaying, onDate }) {
  const title = (dir) => (days[index + dir] ? dateLabel(days[index + dir]) : undefined);
  return (
    <div className="mk-play">
      <button
        aria-label="Previous observation"
        title={title(-1)}
        disabled={index <= 0}
        onClick={() => onPick(days[index - 1])}
      >
        <ChevronLeft />
      </button>
      <button
        aria-label={playing ? "Pause replay" : "Play replay"}
        onClick={() => {
          if (!playing && index === days.length - 1) onDate(days[0]);
          setPlaying(!playing);
        }}
      >
        {playing ? <Pause /> : <Play />}
      </button>
      <button
        aria-label="Next observation"
        title={title(1)}
        disabled={index >= days.length - 1}
        onClick={() => onPick(days[index + 1])}
      >
        <ChevronRight />
      </button>
    </div>
  );
}

export default function MarketTimeline({
  view,
  points,
  onDate,
  onRange,
  onOpen,
  active,
  onErrorRetry,
  loading,
  showLatest,
  timing,
  showComparison,
  mini,
  plotOpen,
  setPlotOpen,
}) {
  const { event, id, days, day, range, cursor } = view;
  const [playing, setPlaying] = useState(false);
  const inspection = view.quote;
  const last = points.at(-1)?.[0];
  const history = useMemo(() => {
    const earliest = dayNumber(last) - ranges[range];
    return points.map(([d]) => d).filter((d) => dayNumber(d) >= earliest);
  }, [last, range, points]);
  const windowDates = event
    ? [...Object.keys(view.views[event.layer].items), ...days, event.day].sort()
    : history;
  const start = windowDates[0];
  const end = windowDates.at(-1);
  const graph = useMemo(() => chartGeometry(points, start, end), [points, start, end]);
  const single = days?.length === 1;
  const dates = single ? graph.visible.map(([d]) => d) : (days ?? history);
  const index = days?.indexOf(day);
  const matched =
    !event && view.model.catalog[view.focus] && view.node?.id === id
      ? observationPrices(points, view.node)
      : [];
  const reportDate = matched[1]?.[0];
  const date = single
    ? dates.includes(inspection)
      ? inspection
      : priceOn(points, day)?.[0]
    : day || (history.includes(cursor) ? cursor : history.includes(reportDate) ? reportDate : last);
  const select = (d) => {
    setPlaying(false);
    onDate(!event && d === last && !reportDate ? null : d);
  };
  useEffect(() => {
    if (!playing || !days) return;
    if (!active) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      if (index === days.length - 1) setPlaying(false);
      else onDate(days[index + 1]);
    }, 1250);
    return () => clearTimeout(timer);
  }, [playing, index, active, days, onDate]);
  const current = date ? priceOn(points, date) : null;
  const aligned = Boolean(reportDate && reportDate === current?.[0]);
  const base = aligned
    ? matched[0]
    : priceOn(points, event && (date || day) >= event.day ? event.day : start);
  const markers = event
    ? []
    : view.extra?.reports
      ? view.extra.reports
          .filter((r) => r.day >= start && r.day <= end && points.some(([d]) => d === r.day))
          .map((r) => ({ id: r.day, day: r.day, title: "USDA WASDE", report: true }))
          .reverse()
      : events
          .filter(
            (e) =>
              e.goods.includes(id) &&
              (!view.code || e.iso.includes(view.code)) &&
              e.day >= start &&
              e.day <= end,
          )
          .sort((a, b) => a.day.localeCompare(b.day));
  const [commodity, , unit] = markets[id];
  const browsing = !event && date !== last;
  const pair = event && sessionPair(points, event.day);
  const paired = pair && current?.[0] === pair[1][0];
  const reference = pair && current?.[0] === pair[0][0] && day === event.day && !showComparison;
  const latest = showLatest && !event && !browsing;
  const prior = points.at(-2);
  return (
    <section
      className="mk-time"
      aria-label="Market timeline"
      data-mini={mini || undefined}
      data-expanded={plotOpen}
      data-overview={!event}
      data-full-quote={showLatest && !event}
    >
      <div className="mk-line">
        {mini && (
          <svg
            className="mk-overview-spark"
            viewBox="0 0 1000 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d={graph.line}
              stroke="currentColor"
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1.6"
            />
          </svg>
        )}
        {event ? (
          <>
            {!single && (
              <Playback
                days={days}
                index={index}
                onPick={select}
                playing={playing}
                setPlaying={setPlaying}
                onDate={onDate}
              />
            )}
            <div className="mk-day">
              <strong>
                {single && "One image · "}
                {dateLabel(day)}
                {!single && <span className="mk-image-label"> image</span>}
              </strong>
              {!single && (
                <small>
                  {days[index + 1] ? "Next · " + dateLabel(days[index + 1], false) : "Last image"}
                </small>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="segmented mk-range" role="group" aria-label="Price history">
              {Object.keys(ranges).map((key) => (
                <button key={key} aria-pressed={range === key} onClick={() => onRange(key)}>
                  {key}
                </button>
              ))}
            </div>
            {browsing ? (
              <button className="mk-back" onClick={() => select(last)}>
                Latest
              </button>
            ) : (
              <strong className="mk-series">
                {commodity}
                {!showLatest && " · " + unit}
              </strong>
            )}
          </>
        )}
        <div
          className="mk-value"
          id="market-quote-at-date"
          aria-live={playing ? "off" : "polite"}
          aria-atomic="true"
        >
          {current ? (
            <>
              {latest && (
                <span className="mk-timing">
                  {dateLabel(current[0])} · {timing}
                  {prior && base && prior[0] !== base[0] && (
                    <span className="fs-prior"> · {delta(current[1], prior[1])} 1D</span>
                  )}
                </span>
              )}
              {(event ? current[0] !== day || single : browsing) && (
                <span className="mk-quote-day">
                  {dateLabel(current[0], !event || current[0].slice(0, 4) !== day.slice(0, 4))}
                  {event && " quote"}
                </span>
              )}
              {(event || browsing || showLatest) && (
                <strong>
                  {amount(current[1])} {unit}
                </strong>
              )}
              {reference && (
                <span className="mk-next-change">
                  Next session · {dateLabel(pair[1][0], false)} {delta(pair[1][1], pair[0][1])}
                </span>
              )}
              {base && !(paired && showComparison) && current[0] !== base[0] && (
                <span className="mk-comparison">
                  <span
                    className={
                      "mk-badge" +
                      (current[1] === base[1] ? "" : current[1] > base[1] ? " mk-up" : " mk-down")
                    }
                  >
                    {delta(current[1], base[1])}
                  </span>{" "}
                  vs{" "}
                  <span className="mk-base-date">
                    {dateLabel(base[0], base[0].slice(0, 4) !== date.slice(0, 4))}
                  </span>
                  {browsing && !aligned && <span className="mk-base-start">start</span>}
                </span>
              )}
            </>
          ) : points.length ? (
            "No recent quote"
          ) : loading ? (
            "Loading prices…"
          ) : (
            <button onClick={onErrorRetry}>Retry prices</button>
          )}
        </div>
        <button
          className="mk-expand"
          aria-expanded={plotOpen}
          aria-controls="market-plot"
          aria-label={plotOpen ? "Collapse chart" : "Expand chart"}
          onClick={() => setPlotOpen(!plotOpen)}
        >
          {plotOpen ? <ChevronDown size={18} /> : <ChartLine size={18} />}
        </button>
      </div>
      <div id="market-plot" hidden={!plotOpen}>
        {start && end ? (
          <>
            <Plot
              key={start + end}
              graph={graph}
              dates={dates}
              selected={date}
              current={current}
              observation={day}
              onPick={select}
              event={event}
              inspect={single}
            />
            <Axis
              graph={graph}
              end={end}
              event={event}
              markers={markers}
              onOpen={view.extra?.reports ? (e) => onDate(e.day) : onOpen}
            />
          </>
        ) : (
          <>
            <div className="mk-plot mk-empty-plot" />
            <div className="mk-axis" />
          </>
        )}
      </div>
    </section>
  );
}
