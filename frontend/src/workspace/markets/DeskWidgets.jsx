import ChartRange from "./ChartRange.jsx";
import { useState } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { fmt, signed, sources, titleOf } from "./deskModel.js";
import { dateLabel } from "./model.js";
import { useDesk } from "./useDesk.js";

export function Day({ day }) {
  if (!day) return null;
  return (
    <time dateTime={day}>
      {day.length === 7
        ? new Date(day + "-01T12:00Z").toLocaleDateString("en-US", {
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          })
        : dateLabel(day.slice(0, 10))}
    </time>
  );
}
export function Reference({ source, url, children }) {
  const [name, href] = sources[source] || [];
  return (
    <a className="md-link" target="_blank" rel="noreferrer" href={url || href}>
      {children || name} <ArrowUpRight size={12} aria-hidden="true" />
    </a>
  );
}
export function Change({ value }) {
  if (!Number.isFinite(value)) return null;
  return (
    <span className={"md-change " + (value > 0 ? "mk-up" : value < 0 ? "mk-down" : "")}>
      {signed(value, 2)}%
    </span>
  );
}
export function Line({
  series,
  mini = false,
  selected,
  second,
  onSelect,
  onPreview,
  area = false,
  label,
  comparison = false,
  inspectLabel = "Inspect history",
}) {
  if (!series || series.length < 2) return null;
  const values = series.map((s) => s[1]);
  const peer = comparison ? series.map((row) => row[2]) : [];
  const low = Math.min(...values, ...peer),
    high = Math.max(...values, ...peer);
  const w = mini ? 64 : 264,
    h = mini ? 28 : 86;
  const pos = (v, i) => [
    3 + ((w - 6) * i) / (values.length - 1),
    high === low ? h / 2 : h - 6 - ((h - 12) * (v - low)) / (high - low),
  ];
  const points = values.map(pos);
  const path = (data) => data.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" ");
  const secondary = peer.map(pos);
  const index = selected != null ? Math.min(selected, values.length - 1) : values.length - 1;
  const [x, y] = points[index] || points.at(-1);
  return (
    <div className={mini ? "md-mini" : "md-chart"}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        {area && (
          <polygon fill="currentColor" fillOpacity=".06" points={`3,${h} ${path(points)} ${w - 3},${h}`} />
        )}
        {!mini && (
          <path
            d={`M 3 ${points[0][1]} H ${w - 3}`}
            stroke="currentColor"
            strokeOpacity=".32"
            strokeDasharray="3 4"
          />
        )}
        <polyline
          points={path(points)}
          vectorEffect="non-scaling-stroke"
          stroke="currentColor"
          strokeWidth={mini ? 1.3 : 1.75}
          strokeLinejoin="round"
          fill="none"
        />
        {comparison && (
          <g color="var(--mk-compare)">
            <polyline
              points={path(secondary)}
              vectorEffect="non-scaling-stroke"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinejoin="round"
              fill="none"
            />
            <rect x={x - 2.5} y={secondary[index][1] - 2.5} width="5" height="5" fill="currentColor" />
          </g>
        )}
        {!mini && selected != null && (
          <line x1={x} x2={x} y1="0" y2={h} stroke="currentColor" opacity=".34" />
        )}
        {points[second] && second !== index && (
          <circle cx={points[second][0]} cy={points[second][1]} r={3} fill="var(--warning)" />
        )}
        <circle cx={x} cy={y} r={mini ? 2 : 3} fill="currentColor" />
      </svg>
      {onSelect && (
        <ChartRange
          aria-label={inspectLabel}
          title={label}
          aria-valuetext={label + " · " + series[index]?.slice(0, comparison ? 3 : 2).join(" · ")}
          min={0}
          max={values.length - 1}
          value={Math.min(index, values.length - 1)}
          commit={onSelect}
          preview={onPreview}
          onPointerLeave={() => onPreview?.(null)}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse") {
              const box = e.currentTarget.getBoundingClientRect();
              onPreview?.(
                Math.round(
                  Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (values.length - 1),
                ),
              );
            }
          }}
        />
      )}
    </div>
  );
}
export function Trace({
  series,
  label,
  unit,
  decimals = 2,
  change,
  months = false,
  initial,
  second,
  detail,
  onInspect,
  selectedDay,
}) {
  const [local, setCursor] = useState(null);
  const [preview, setPreview] = useState(null);
  if (!series?.length) return <p>Reading unavailable.</p>;
  const base = initial ?? (months ? 0 : series.length - 1);
  const cursor = selectedDay === undefined ? local : series.findIndex((r) => r[0] === selectedDay);
  const i = cursor != null && cursor >= 0 && cursor < series.length ? cursor : base;
  function inspect(index) {
    setCursor(index);
    onInspect?.(index == null ? null : series[index][0]);
  }
  const [day, value] = series[i];
  return (
    <section className="md-trace">
      <div className="md-meta">
        <span>{label}</span>
        <span>
          <Day day={day} />
        </span>
      </div>
      <div className="md-num">
        <strong>{fmt(value, decimals)}</strong>
        <small>{unit}</small>
        {i === series.length - 1 && <Change value={change} />}
      </div>
      <Line
        area
        series={series}
        label={label + " · " + unit}
        selected={preview ?? i}
        second={second}
        onPreview={setPreview}
        onSelect={inspect}
      />
      {series[preview] && preview !== i && (
        <small className="mr-tooltip">
          <Day day={series[preview][0]} /> · {fmt(series[preview][1], decimals)} {unit}
        </small>
      )}
      {series.length > 1 && (
        <div className="md-meta">
          <span>
            <Day day={series[0][0]} />
          </span>
          {cursor != null && i !== base ? (
            <button onClick={() => inspect(null)}>{months ? "Nearest" : "Latest"}</button>
          ) : (
            <span>
              <Day day={series.at(-1)[0]} />
            </span>
          )}
        </div>
      )}
      {detail?.(series[i], i)}
    </section>
  );
}
export function Stat({ label, children, note }) {
  return (
    <div className="md-stat">
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <strong>{children}</strong>
    </div>
  );
}
export function Row({ title, note, onClick, value, children, active, onHover }) {
  return (
    <button
      className="md-row"
      type="button"
      onClick={onClick}
      data-active={active || undefined}
      aria-pressed={active}
      onFocus={() => onHover?.(true)}
      onBlur={() => onHover?.(false)}
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
    >
      <span>
        {title}
        {note && <small>{note}</small>}
      </span>
      {children}
      {value != null ? (
        <span className="md-right">{value}</span>
      ) : (
        <ChevronRight size={15} aria-hidden="true" />
      )}
    </button>
  );
}
export function Links({ keys }) {
  const { view, go, onHighlight } = useDesk();
  return keys
    .filter((k) => titleOf(k, view.model))
    .map((k) => (
      <Row
        key={k}
        title={titleOf(k, view.model)}
        onHover={(v) => onHighlight(v ? k : null)}
        note={view.model.catalog[k]?.label}
        onClick={() => go(k)}
      />
    ));
}
export function Tabs({ options, value, set }) {
  return (
    <div className="md-tabs segmented">
      {Object.entries(options).map(([key, label]) => (
        <button type="button" key={key} aria-pressed={value === key} onClick={() => set(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}
export function Missing() {
  return <p>Source unavailable. The last successful readings will return when the feed reconnects.</p>;
}
export function Search({ placeholder }) {
  const { view, change } = useDesk();
  return (
    <input
      type="search"
      className="mk-filter"
      value={view.q}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => change({ q: e.target.value.slice(0, 100) }, true)}
    />
  );
}
