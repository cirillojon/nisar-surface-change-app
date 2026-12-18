import ChartRange from "./ChartRange.jsx";
import { useState, useTransition } from "react";
import { amount, dateLabel } from "./model.js";
import { pct, signed } from "./deskModel.js";
import { hour, deliveryMonth } from "./research.js";

function dateStamp(day, seconds = false) {
  if (typeof day === "number")
    return (
      new Date(day).toLocaleString("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }) + " UTC"
    );
  return day?.length === 7 ? deliveryMonth(day) : dateLabel(day, !seconds);
}
const format = (v, unit) =>
  unit === "Δ" ? signed(v, 2) + "%" : (unit === "USD" ? v.toFixed(2) : amount(v)) + " " + unit;

// Row = time, primary, optional second value, optional raw values.
// On hourly plots timestamps identify the end of a completed trading interval.
export default function ResearchChart({
  rows,
  unit,
  series,
  second,
  selected,
  pick,
  events = [],
  volume = false,
  curve = false,
  terminal,
  terminalLabel,
  terminalTime,
  observation,
  reportWindow = false,
  source,
  header,
  tools,
  label = dateStamp,
  pointsChange = false,
  loading = false,
}) {
  const [hover, setHover] = useState(null);
  const [locked, lock] = useState(null);
  const [pending, startTransition] = useTransition();
  const chartClass = volume ? "mr-chart mr-hourly" : "mr-chart";
  if (loading || rows.length < 2)
    return (
      <div className={chartClass} aria-busy={loading}>
        {header}
        {tools && (
          <div className="mr-values" data-tools>
            <div key="reading" className="fm-reading">
              {tools}
            </div>
          </div>
        )}
        <p role="status">
          {loading ? "Loading price history…" : "Fewer than two matching observations for this window."}
        </p>
      </div>
    );
  const last = rows.length - 1;
  // Hover previews change the readout without moving the date or reset action.
  // A controlled range needs the next position before the router commits a URL change.
  const pinned = pick && !pending ? selected : locked;
  const pinnedIndex = pinned == null ? -1 : rows.findIndex((r) => r[0] === pinned);
  const ix = hover == null ? pinnedIndex : rows.findIndex((r) => r[0] === hover);
  const i = ix < 0 ? last : ix;
  const current = rows[i],
    first = rows[0],
    end = rows[last];
  const isHour = typeof first[0] === "number";
  const count = second ? 2 : 1;
  const values = rows.flatMap((r) => r.slice(1, count + 1));
  if (Number.isFinite(terminal)) values.push(terminal);
  const high = Math.max(...values),
    low = Math.min(...values);
  const pad = (high - low) * 0.08 || 1;
  const y = (v) => 221 - ((v - low + pad) / (high - low + 2 * pad)) * 211;
  const time = (t) => (isHour ? t : Date.parse(t));
  const extent = terminalTime || end[0];
  const x = (t) => 6 + (888 * (time(t) - time(first[0]))) / (time(extent) - time(first[0]) || 1);
  // Preserve elapsed time. An SVG move alone paints nothing for a single traded hour.
  const gapBefore = (i) => isHour && i > 0 && rows[i][0] - rows[i - 1][0] > hour;
  const xy = (r, j = 1) => x(r[0]).toFixed(2) + "," + y(r[j]).toFixed(2);
  const path = (j) => rows.map((r, k) => (k === 0 || gapBefore(k) ? "M" : "L") + xy(r, j)).join(" ");
  const gaps = [],
    isolated = [];
  if (isHour)
    rows.forEach((r, k) => {
      if (gapBefore(k)) gaps.push("M" + xy(rows[k - 1]) + "L" + xy(r));
      if ((!k || gapBefore(k)) && (k === last || gapBefore(k + 1))) isolated.push("M" + xy(r) + "h0");
    });
  const peak = volume ? Math.max(...rows.map((r) => r[3])) : 0;
  const tick = (v) =>
    unit === "Δ"
      ? signed(v, 2) + "%"
      : Math.abs(v) > 99999
        ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v)
        : amount(v);
  const action = (r) => {
    lock(r[0]);
    if (pick) startTransition(() => pick(r[0]));
  };
  function nearest(fraction) {
    const pos = fraction * 900;
    return rows.reduce(
      (best, r, j) => (Math.abs(pos - x(r[0])) < Math.abs(pos - x(rows[best][0])) ? j : best),
      0,
    );
  }
  function preview(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const near = rows[nearest((e.clientX - box.left) / box.width)];
    if (e.type === "click") action(near);
    if (e.type !== "click") setHover(near[0]);
    else setHover(null);
  }
  const anchor = observation?.change != null && rows.find(([day]) => day === observation.previousDay);
  const marks = events.filter((e) => e.day >= first[0] && e.day <= end[0]);
  const delta =
    curve || observation || reportWindow || second || unit === "Δ"
      ? null
      : pointsChange
        ? current[1] - first[1]
        : pct(current[1], first[1]);
  const ticks = high === low ? [low] : [high, (high + low) / 2, low];
  return (
    <div className={chartClass}>
      {header}
      <div className="mr-values" data-tools={!!tools || undefined}>
        <div>
          <small>
            <i className="mr-key" aria-hidden="true" />
            {observation ? (hover && hover !== selected ? "Preview" : "Selected report") : series}
          </small>
          <strong>{format(current[1], unit)}</strong>
          {second && (
            <small>
              {unit === "Δ" && series.endsWith("USD") ? current[3].toFixed(2) : amount(current[3])}
            </small>
          )}
        </div>
        {second ? (
          <div>
            <small>
              <i className="mr-key" aria-hidden="true" />
              {second}
            </small>
            <strong>{format(current[2], unit)}</strong>
            <small>{current[4].toFixed(2)}</small>
          </div>
        ) : (
          delta != null &&
          unit !== "Δ" && (
            <div>
              <small>Since {label(first[0])}</small>
              <b className={delta < 0 ? "mk-down" : "mk-up"}>
                {signed(delta, 2)}
                {pointsChange ? " pp" : "%"}
              </b>
            </div>
          )
        )}
        <div key="reading" className="fm-reading">
          {tools}
          <small className="fm-day">{label(current[0])}</small>
          {volume && (
            <small>
              {current[3]?.toLocaleString("en-US") ?? "—"} {current[3] === 1 ? "trade" : "trades"}
            </small>
          )}
          {pinnedIndex >= 0 && pinnedIndex !== (curve ? 0 : last) && (
            <button
              onClick={() => {
                lock(null);
                pick?.(null);
              }}
            >
              {curve ? "Reset" : "Latest"}
            </button>
          )}
        </div>
      </div>
      {second && (
        <small className="mr-difference">
          {series.split(" · ")[0]} minus {second.split(" · ")[0]} · {signed(current[1] - current[2], 2)} pp
        </small>
      )}
      <div className="mr-plot">
        <svg viewBox="0 0 900 260" preserveAspectRatio="none" aria-hidden="true">
          {anchor && (
            <rect
              x={x(anchor[0])}
              y="0"
              height="260"
              width={x(observation.day) - x(anchor[0])}
              fill="var(--mk-chart)"
              opacity=".14"
            />
          )}
          {ticks.map((v, k) => (
            <path key={k} d={"M0 " + y(v) + "H900"} stroke="var(--border)" strokeDasharray="4 5" />
          ))}
          {low < 0 && high > 0 && <path d={"M0 " + y(0) + "H900"} stroke="var(--control-border)" />}
          {peak > 0 && (
            <path
              d={rows.map((r) => "M" + x(r[0]) + " 260v-" + (32 * r[3]) / peak).join(" ")}
              stroke="var(--accent)"
              strokeOpacity=".35"
              strokeWidth={Math.min(24, Math.max(0.7, 680 / (1 + (extent - first[0]) / hour)))}
            />
          )}
          {gaps.length > 0 && (
            <path
              className="mr-gaps"
              d={gaps.join(" ")}
              fill="none"
              stroke="var(--mk-chart)"
              strokeOpacity=".7"
              strokeDasharray="3 4"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {isolated.length > 0 && (
            <path
              className="mr-isolated"
              d={isolated.join(" ")}
              fill="none"
              stroke="var(--mk-chart)"
              strokeWidth="3.5"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {Array.from({ length: count }, (_, k) => (
            <path
              key={k}
              d={path(k + 1)}
              stroke={k ? "var(--mk-compare)" : "var(--mk-chart)"}
              fill="none"
              strokeLinejoin="round"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path
            d={"M" + x(current[0]) + " 0V260"}
            stroke="var(--fg-muted)"
            strokeOpacity=".55"
            strokeDasharray="3 3"
          />
        </svg>
        {ticks.map((v, k) => (
          <small key={k} style={{ top: y(v) / 2.6 + "%" }}>
            {tick(v)}
          </small>
        ))}
        {anchor &&
          [anchor, [observation.day, observation.value]].map(([t, v]) => (
            <b className="mr-anchor" key={t} style={{ left: x(t) / 9 + "%", top: y(v) / 2.6 + "%" }} />
          ))}
        {marks.map((e) => (
          <i key={e.id} title={e.title || label(e.day)} style={{ left: x(e.day) / 9 + "%" }} />
        ))}
        {[current[1], second ? current[2] : terminal].map(
          (v, k) =>
            Number.isFinite(v) && (
              <b
                key={k}
                className={k ? (second ? "mr-comparison" : "mr-amber") : ""}
                style={{ left: x(k && !second ? extent : current[0]) / 9 + "%", top: y(v) / 2.6 + "%" }}
              />
            ),
        )}
        {Number.isFinite(terminal) && terminalLabel && (
          <span className="mr-reopen" style={{ top: y(terminal) / 2.6 + "%" }}>
            {terminalLabel} · {signed(terminal, 2)}%
          </span>
        )}
        <ChartRange
          aria-label={"Inspect " + series}
          aria-valuetext={
            label(current[0]) +
            " · " +
            format(current[1], unit) +
            (second ? " · " + second + " " + format(current[2], unit) : "")
          }
          min="0"
          max={last}
          value={i}
          at={nearest}
          preview={(j) => setHover(j == null ? null : rows[j][0])}
          commit={(j) => {
            setHover(null);
            action(rows[j]);
          }}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse") preview(e);
          }}
          onClick={preview}
          onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setHover(null);
              lock(null);
              pick?.(null);
            }
          }}
        />
      </div>
      <div className="mr-axis">
        <span>{label(first[0])}</span>
        {curve &&
          rows.slice(1, -1).map(([m], j) => (
            <span
              key={m}
              className="mr-maturity"
              style={{
                left: x(m) / 9 + "%",
                display: last > 5 && (j + 1) % Math.ceil(last / 5) ? "none" : undefined,
              }}
            >
              {deliveryMonth(m).slice(0, 3)}
            </span>
          ))}
        <span>{label(extent)}</span>
      </div>
      {second && pinnedIndex >= 0 && pinnedIndex !== last && (
        <div className="mr-endpoints">
          {[
            [series, end[1]],
            [second, end[2]],
          ].map(([name, val]) => (
            <span key={name}>
              <i className="mr-key" aria-hidden="true" />
              {name.split(" · ")[0]} {signed(val, 2)}%
            </span>
          ))}
          <small>at {label(end[0])}</small>
        </div>
      )}
      {marks.length > 0 && !volume && (
        <small>◆ {marks.map((e) => (e.title || "Report") + " · " + label(e.day)).join(" / ")}</small>
      )}
      {(source || gaps.length > 0) && (
        <small>
          {source}
          {gaps.length > 0 && " Dashed lines connect closes across missing hours."}
        </small>
      )}
    </div>
  );
}
