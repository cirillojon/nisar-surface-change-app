import { useQueries } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { api } from "../../services/api.js";
import { delta, amount, dateLabel, dayNumber, events, markets, nearestDay, priceOn } from "./model.js";
import { changePct, climate, lensPatch, mills, pointsFor, signed, study } from "./intelligence.js";
import { Mills, Source } from "./SupplyPanel.jsx";
import shutdown from "./shutins.json";

export function Headline({ view, points, open, explore }) {
  const { id, cursor } = view;
  const selected = points.find(([d]) => d === cursor);
  const day = selected?.[0] || points.at(-1)?.[0];
  const index = selected ? points.indexOf(selected) : points.length - 1;
  const move = index > 0 ? study(points, points[index - 1][0]) : null;
  const historical = selected && index < points.length - 1;
  const nearby = historical
    ? events
        .filter(
          (e) =>
            e.goods.includes(id) &&
            (!view.code || e.iso.includes(view.code)) &&
            Math.abs(dayNumber(e.day) - dayNumber(day)) <= 7,
        )
        .sort(
          (a, b) =>
            Math.abs(dayNumber(a.day) - dayNumber(day)) - Math.abs(dayNumber(b.day) - dayNumber(day)),
        )
    : [];
  const sample = pointsFor(id, "conditions", view.records)[0];
  const lead = {
    sugar: [
      "crush",
      "Brazil · Sugar output " + changePct(mills.values["Tot."][1][1], mills.values["Tot."][0][1]),
      "Center-South · Sep 16–30, 2026 vs 2025",
    ],
    oil: ["francine", "Gulf oil shut-ins reached 41.85%", "Offshore output · Sep 13, 2024"],
    gas: ["francine", "Gulf gas shut-ins reached 53.32%", "Offshore output · Sep 12, 2024"],
    rice: ["mekong", "An Giang · Open water rose to 9.6%", "NISAR sample · Jul 25 – Sep 11, 2026"],
    copper: ["escondida", "Escondida · Strike suspended", "Labor agreement · Aug 16, 2024"],
    lithium: ["atacama", "Atacama · New lithium agreement", "Codelco and SQM · May 31, 2024"],
  }[id];
  return (
    <section className="mi-headline">
      {historical && (
        <small className="mi-frequency">
          {move && move.n
            ? (historical ? dateLabel(day, false) + " · " : "") +
              move.similar +
              " of " +
              move.n +
              " prior moves as large or larger"
            : "Daily moves · waiting for history"}
        </small>
      )}
      {historical ? (
        nearby.length ? (
          nearby.map((e) => (
            <button key={e.id} className="mk-row" onClick={() => open(e)}>
              <span>
                {e.title}
                <small>Within 7 days · {dateLabel(e.day)}</small>
              </span>
              <ChevronRight size={15} />
            </button>
          ))
        ) : (
          <small>No recorded event within 7 days of {dateLabel(day)}.</small>
        )
      ) : (
        <button
          className="mk-row"
          onClick={() =>
            lead
              ? open(events.find((e) => e.id === lead[0]))
              : explore(lensPatch("conditions", null, sample.key))
          }
        >
          <span>
            <strong>{lead ? lead[1] : sample.name + " · Rain " + signed(sample.diff) + "%"}</strong>
            <small>
              {lead
                ? "History · " + lead[2]
                : "30 days to " + dateLabel((view.records.conditions || climate).end) + " vs 10-year mean"}
            </small>
          </span>
          <ChevronRight size={15} />
        </button>
      )}
    </section>
  );
}

function ShutIns({ view, change, points }) {
  const { report, day, id, days } = view;
  const row =
    shutdown.find((r) => r.day === report) || shutdown.find((r) => r.day === day) || shutdown.at(-1);
  const quote = priceOn(points, row.day);
  const peak = shutdown.reduce((a, b) => (a[id] > b[id] ? a : b));
  return (
    <section className="mk-block mi-data">
      <h3>
        Gulf production offline <b>{row[id]}%</b>
      </h3>
      <small>Estimated share shut in · {dateLabel(row.day)}</small>
      <div className="mi-shutdown" role="group" aria-label="Daily shutdown reports">
        {shutdown.map((r) => (
          <button
            key={r.day}
            aria-pressed={r === row}
            aria-label={dateLabel(r.day) + " · " + r[id] + "%"}
            onClick={() => change({ report: r.day, date: nearestDay(days, r.day) }, true)}
          >
            <i style={{ height: (r[id] / peak[id]) * 55 + "px" }} />
            {Number(r.day.slice(-2))}
          </button>
        ))}
      </div>
      <StatLine name={"Peak · " + dateLabel(peak.day, false)}>{peak[id]}%</StatLine>
      <StatLine name="Sep 17">{shutdown.at(-1)[id]}%</StatLine>
      <small>
        Nearest image · {dateLabel(day)}
        {quote ? " · " + amount(quote[1]) + " " + markets[id][2] + " on " + dateLabel(quote[0], false) : ""}
      </small>
      <Source href={row.url}>BSEE · {dateLabel(row.day)}</Source>
    </section>
  );
}

function StatLine({ name, children }) {
  return (
    <div className="mi-stat">
      <span>{name}</span>
      <strong>{children}</strong>
    </div>
  );
}

const colors = ["var(--mk-chart)", "var(--mk-compare)", "var(--mk-iris)"];
function Comparison({ event, id, points }) {
  const ids = event.goods.filter((key) => key !== id);
  const data = useQueries({
    queries: ids.map((key) => ({
      queryKey: ["market", key],
      queryFn: async ({ signal }) => (await api.get("/api/markets/" + key, { signal })).data,
      staleTime: 90000,
      retry: 1,
    })),
  });
  const series = [points, ...data.map((q) => q.data?.points || [])].map((rows, i) => {
    const base = priceOn(rows, event.day);
    const values = base
      ? rows
          .slice(rows.indexOf(base), rows.indexOf(base) + 6)
          .filter(([d]) => dayNumber(d) - dayNumber(event.day) <= 14)
          .map(([, v]) => (100 * v) / base[1])
      : [];
    return { name: markets[[id, ...ids][i]][0], values, color: colors[i] };
  });
  const all = series.flatMap((s) => s.values);
  const lo = Math.min(99, ...all),
    hi = Math.max(101, ...all);
  const y = (v) => 6 + (76 * (hi - v)) / (hi - lo);
  return (
    <div className="mi-comparison">
      <small>Event close = 100 · next five sessions</small>
      <svg viewBox="0 0 260 90" role="img" aria-label="Benchmark prices indexed to the event close">
        <path d={"M3 " + y(100) + "H257"} stroke="var(--control-border)" strokeDasharray="3 4" />
        {series.map(({ name, color, values }, i) => (
          <polyline
            key={name}
            stroke={color}
            strokeDasharray={i === 1 ? "6 3" : i === 2 ? "2 2" : undefined}
            strokeWidth="2"
            fill="none"
            points={values.map((v, j) => [4 + j * 50, y(v)].join(",")).join(" ")}
          />
        ))}
      </svg>
      {series.map(({ name, color, values }, i) => (
        <StatLine key={name} name={<span style={{ color }}>{name}</span>}>
          {values.length === 6
            ? values.at(-1).toFixed(2)
            : data[i - 1]?.isFetching
              ? "Loading…"
              : "Insufficient prices"}
        </StatLine>
      ))}
      <small>Each contract follows its own trading calendar.</small>
    </div>
  );
}

export function EventStudy({ view, points, change, open, children }) {
  const { id, event } = view;
  const peers = events.filter((e) => e !== event && e.goods.includes(id));
  return (
    <>
      {event.id === "crush" && <Mills view={view} change={change} />}
      {event.id === "francine" && <ShutIns view={view} points={points} change={change} />}
      <section className="mk-block mi-data mk-session">
        <h3>
          {markets[id][0]} · Futures <small>{dateLabel(event.day)}</small>
        </h3>
        {children}
        {[1, 5].map((n) => {
          const result = study(points, event.day, n);
          return (
            <div key={n} className="mi-outcome">
              <StatLine name={n === 1 ? "One session" : "Five sessions"}>
                {result ? delta(result.after[1], result.base[1]) : "Unavailable"}
              </StatLine>
              {result && (
                <small>
                  {dateLabel(result.base[0], false)} – {dateLabel(result.after[0], false)} ·{" "}
                  {result.similar} of {result.n} prior moves as large or larger
                </small>
              )}
            </div>
          );
        })}
        <small>
          Absolute moves through the event date form the baseline. Rolls can affect prices. Timing alone
          cannot establish cause.
        </small>
        {event.goods.length > 1 && (
          <>
            <button
              className="mk-row"
              aria-expanded={view.compare}
              onClick={() => change({ compare: view.compare ? null : "1" }, true)}
            >
              {view.compare ? "Hide comparison" : "Compare contracts"}
              <ChevronRight size={15} />
            </button>
            {view.compare && <Comparison event={event} id={id} points={points} />}
          </>
        )}
        {peers.length > 0 && (
          <details>
            <summary>Other {markets[id][0].toLowerCase()} events</summary>
            {peers.map((e) => {
              const after = study(points, e.day, 5);
              return (
                <button className="mk-row" key={e.id} onClick={() => open(e)}>
                  <span>
                    {e.title}
                    <small>{dateLabel(e.day)} · five sessions</small>
                  </span>
                  {after ? signed(after.move) + "%" : "—"}
                </button>
              );
            })}
          </details>
        )}
      </section>
    </>
  );
}
