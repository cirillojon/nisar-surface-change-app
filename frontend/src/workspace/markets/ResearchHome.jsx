import ChartRange from "./ChartRange.jsx";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { dateLabel } from "./model.js";
import { instruments, signed } from "./deskModel.js";
import { fundReturns, route } from "./research.js";
import ResearchTable from "./ResearchTable.jsx";
import "./research-home.css";

const periods = [
  ["5", "1W"],
  ["21", "1M"],
  ["63", "3M"],
];
const colors = {
  SPY: "var(--mk-chart)",
  QQQ: "var(--mk-iris)",
  DBA: "var(--mk-compare)",
  COPX: "var(--warning)",
  XLE: "var(--positive)",
};

function FundChart({ view, change, windowSize, dates, lines }) {
  const [hover, setHover] = useState(null);
  const [pinned, setPinned] = useState(null);
  const [highlight, setHighlight] = useState(null);
  const last = dates.length - 1;
  const index = Math.min(hover ?? pinned ?? last, last);
  const inspecting = hover != null || pinned != null;
  const session = dateLabel(dates[index]);
  const moves = lines.flatMap((line) => line.moves);
  const high = Math.max(...moves),
    low = Math.min(...moves);
  const interval = Math.max(0.1, (high - low) / 4);
  const scale = 10 ** Math.floor(Math.log10(interval));
  const step = scale * [1, 2, 2.5, 5, 10].find((k) => k * scale >= interval);
  const top = high === low ? 1 : Math.ceil(high / step),
    bottom = high === low ? -1 : Math.floor(low / step);
  const ticks = Array.from({ length: top - bottom + 1 }, (_, i) => (top - i) * step);
  const x = (i) => (100 * i) / last;
  const divisions = Math.min(4, last);
  const marks = Array.from({ length: divisions + 1 }, (_, i) => Math.round((last * i) / divisions));
  const y = (v) => (100 * (top - v / step)) / (top - bottom);

  function sessionAt(event) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round((last * (event.clientX - left)) / width)));
  }

  return (
    <div className="rh-comparison">
      <div className="rh-figure">
        <div className="rh-plot">
          {ticks.map((t) => (
            <div key={t} className="rh-grid" data-zero={t === 0} style={{ top: y(t) + "%" }}>
              <small>{signed(t, 2)}%</small>
            </div>
          ))}
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            {lines.map(({ key, moves }) => (
              <polyline
                key={key}
                points={moves.map((v, i) => x(i) + "," + y(v)).join(" ")}
                stroke={colors[key]}
                fill="none"
                vectorEffect="non-scaling-stroke"
                strokeWidth={key === highlight ? 2.6 : 1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={highlight && highlight !== key ? 0.18 : 1}
              />
            ))}
          </svg>
          <div className="rh-guide" style={{ left: x(index) + "%" }}>
            {lines.map(({ key, moves }) => (
              <i
                key={key}
                style={{
                  top: y(moves[index]) + "%",
                  color: colors[key],
                  opacity: highlight && highlight !== key ? 0.18 : 1,
                  zIndex: key === highlight ? 1 : 0,
                }}
              />
            ))}
          </div>
          <ChartRange
            min={0}
            max={last}
            value={index}
            aria-label="Compare fund returns by session"
            aria-valuetext={[
              session,
              ...lines.map(({ key, moves }) => key + " " + signed(moves[index], 2) + "%"),
            ].join(", ")}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" && !e.buttons) setHover(sessionAt(e));
            }}
            onPointerDown={(e) => {
              // Clicks can arrive before the last hover preview has rendered.
              if (e.button === 0 && e.pointerType === "mouse") setPinned(sessionAt(e));
            }}
            onPointerLeave={() => setHover(null)}
            preview={setHover}
            commit={(j) => {
              setHover(null);
              setPinned(j === last ? null : j);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setHover(null);
                setPinned(null);
              }
            }}
          />
        </div>
        <div className="rh-dates">
          {marks.map((i) => {
            const edge = i === 0 || i === last;
            // The end labels include a year and extend inward from the plot edges.
            const nearCursor = inspecting && Math.abs(x(i) - x(index)) < (edge ? 30 : 17);
            return (
              <small key={i} hidden={nearCursor} style={{ left: x(i) + "%" }}>
                {dateLabel(dates[i], edge)}
              </small>
            );
          })}
          {inspecting && (
            <time dateTime={dates[index]} style={{ left: `clamp(52px, ${x(index)}%, 100% - 52px)` }}>
              {session}
            </time>
          )}
        </div>
      </div>
      <div className="rh-legend" role="group" aria-label="ETF returns">
        {lines.map(({ key, moves }) => (
          <button
            key={key}
            data-return={"fund-" + key}
            style={{ "--fund": colors[key] }}
            onPointerEnter={() => setHighlight(key)}
            onPointerLeave={() => setHighlight(null)}
            onFocus={() => setHighlight(key)}
            onBlur={() => setHighlight(null)}
            onClick={() =>
              change({
                ...route(key, view),
                studyMode: "price",
                sub: windowSize,
                date: index === last ? null : dates[index],
              })
            }
          >
            <b>{key}</b>
            <span>{instruments[key][0]}</span>
            <strong>{signed(moves[index], 2)}%</strong>
            <ChevronRight aria-hidden="true" size={14} />
          </button>
        ))}
      </div>
      <div className="rh-caption">
        {pinned != null && pinned !== last ? (
          <button
            className="fm-latest"
            onClick={() => {
              setHover(null);
              setPinned(null);
            }}
          >
            Latest
          </button>
        ) : (
          <small>Yahoo Finance · USD closes</small>
        )}
        <small>
          <span>ETF returns · </span>
          {dates.length} shared sessions
        </small>
      </div>
    </div>
  );
}

export default function ResearchHome(props) {
  const { view, change } = props;
  const windowSize = periods.find(([k]) => k === view.params.get("sub"))?.[0] || "21";
  const { dates, lines } = fundReturns(view.records.securities, Number(windowSize));
  return (
    <div className="rh-home">
      <section className="mr-chart rh-hero" aria-labelledby="rh-performance">
        <div className="rh-title">
          <h3 id="rh-performance">Cross-market performance</h3>
          <div className="mr-tabs" role="group" aria-label="Comparison period">
            {periods.map(([k, label]) => (
              <button key={k} aria-pressed={k === windowSize} onClick={() => change({ sub: k }, true)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {dates.length > 1 ? (
          <FundChart key={windowSize} {...{ view, change, dates, lines, windowSize }} />
        ) : (
          <p role="status">Fund histories are unavailable. Browse individual markets below.</p>
        )}
      </section>
      <section className="rh-explorer" tabIndex={-1} aria-label="Market data">
        <ResearchTable {...props} />
        {view.feedError && <p role="status">Some benchmark quotes are unavailable.</p>}
      </section>
    </div>
  );
}
