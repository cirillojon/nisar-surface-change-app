import { PortContext } from "./SupplyPanel.jsx";
import { observationPrices } from "./research.js";
import { useState } from "react";
import { events, markets, priceOn } from "./model.js";
import { study } from "./intelligence.js";
import {
  analogs,
  atObservation,
  assets,
  fmt,
  grids,
  history,
  journey,
  pct,
  seasonal,
  signed,
  titleOf,
} from "./deskModel.js";
import { Change, Day, Links, Missing, Reference, Row, Stat, Tabs, Trace, Search } from "./DeskWidgets.jsx";
import { FilingMove } from "./DeskFinance.jsx";
import { useDesk } from "./useDesk.js";

function Inspection({ signal }) {
  const { view } = useDesk();
  const { now, prev, contribution } = signal.window;
  return (
    <>
      <h3>Inspections by destination</h3>
      {contribution > 0 && contribution <= 100 && (
        <p>
          China accounted for {fmt(contribution)}% of the {now.total < prev.total ? "decline" : "increase"}{" "}
          in US inspections across five export regions.
        </p>
      )}

      {view.space === "map" && (
        <>
          <small>
            Inspected tonnes · four weeks through <Day day={now.day} /> versus four through{" "}
            <Day day={prev.day} />.
          </small>
          {Object.entries({ china: "China", rest: "Other destinations", total: "All destinations" }).map(
            ([key, label]) => (
              <Stat key={key} label={label} note={fmt(prev[key], 0) + " → " + fmt(now[key], 0)}>
                <Change value={pct(now[key], prev[key])} />
              </Stat>
            ),
          )}
        </>
      )}
      <small>Destination on the inspection record. Delivery and payment are unconfirmed.</small>
    </>
  );
}

function Season({ series }) {
  const [years, setYears] = useState("10");
  const r = seasonal(series, Number(years));
  if (!r) return null;
  const pos = Math.min(100, Math.max(0, ((r.value - r.low) * 100) / (r.high - r.low || 1)));
  return (
    <>
      <h3>Seasonal range</h3>
      <Tabs options={{ 5: "5 years", 10: "10 years" }} value={years} set={setYears} />
      <Stat label="vs seasonal median" note={fmt(r.median, 2) + " · " + r.prior.length + " matches"}>
        <Change value={r.difference} />
      </Stat>
      <div className="md-band">
        <i style={{ left: pos + "%" }} />
      </div>
      <div className="md-meta">
        <span>{fmt(r.low, 2)}</span>
        <span>{fmt(r.high, 2)}</span>
      </div>
      <details className="mk-block">
        <summary>Matched observations</summary>
        <small>
          Nearest week within three days, or the same month of each prior year. Missing periods are skipped.
        </small>
        {r.prior.map(([day, v]) => (
          <Stat key={day} label={<Day day={day} />}>
            {fmt(v, 2)}
          </Stat>
        ))}
      </details>
    </>
  );
}

function Comparison({ signal }) {
  const { view, points, moveDate } = useDesk();
  const [sessions, set] = useState("5");
  const seen = [];
  const rows = analogs(signal).flatMap(({ day, move }) => {
    if (
      day.length === 7 ||
      seen.length === 4 ||
      seen.some(
        (d) =>
          Math.abs(Date.parse(d) - Date.parse(day)) < (signal.period === "4 weeks" ? 28 : 7) * 86400000,
      )
    )
      return [];
    const sample = study(points, day, Number(sessions));
    if (!sample) return [];
    seen.push(day);
    return [{ day, move, sample }];
  });
  if (!rows.length) return null;
  return (
    <details className="mk-block">
      <summary>Similar moves in the past</summary>
      <small>
        Closest changes in the same direction. {markets[view.id][0]} futures from the last session on or
        before each observation. Reports can arrive later.
      </small>
      <Tabs options={{ 1: "1 session", 5: "5 sessions" }} value={sessions} set={set} />
      {rows.map(({ day, move, sample }) => (
        <Row
          key={day}
          title={<Day day={day} />}
          note={signed(move) + "% · indicator"}
          value={
            <>
              <Change value={sample.move} />
              <small>Futures</small>
            </>
          }
          active={view.cursor === sample.base[0]}
          onClick={() => moveDate(sample.base[0])}
        />
      ))}
      <small>Small sample · contracts roll. These comparisons do not establish a cause.</small>
    </details>
  );
}

function Sales() {
  const { view } = useDesk();
  const [key, set] = useState("soybeansChina");
  const data = view.records.sales;
  if (!data) return <Missing />;
  const series = data[key];
  const row = series?.at(-1);
  return (
    <>
      <h3>US export book</h3>
      <select value={key} aria-label="Export sales series" onChange={(e) => set(e.target.value)}>
        {Object.entries({
          soybeansChina: "Soybeans → China",
          soybeans: "Soybeans · all buyers",
          wheatChina: "Wheat → China",
          wheat: "Wheat · all buyers",
          rice: "Rice · all buyers",
          corn: "Corn · all buyers",
          meal: "Soy meal · all buyers",
          soyOil: "Soy oil · all buyers",
        })
          .filter(([k]) => data[k])
          .map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
      </select>
      {row ? (
        <>
          <small>
            Week to <Day day={row.day} /> · tonnes
          </small>
          <Stat label="Weekly net sales" note={<Change value={pct(row.net, series.at(-2)?.net)} />}>
            {fmt(row.net, 0)}
          </Stat>
          <Stat label="Buybacks & cancellations">{fmt(row.cancel, 0)}</Stat>
          <Stat label="Weekly exports">{fmt(row.shipped, 0)}</Stat>
          <h3>Commitments</h3>
          <small>{row.season}</small>
          <div className="md-split">
            <i
              style={{ width: (row.total ? Math.min(100, (row.cumulative / row.total) * 100) : 0) + "%" }}
            />
          </div>
          <Stat label="Exported to date">{fmt(row.cumulative, 0)}</Stat>
          <Stat label="Outstanding sales">{fmt(row.open, 0)}</Stat>
          <Stat label="Total booked">{fmt(row.total, 0)}</Stat>
          <Reference source="sales">USDA · tables 14, 16 & 17</Reference>
        </>
      ) : (
        <Missing />
      )}
    </>
  );
}

function Bids() {
  const { view } = useDesk();
  const [state, set] = useState("Iowa");
  const routes = view.records.corridor;
  if (!routes?.[state]) return <Missing />;
  const [day, gap, a, b] = routes[state].at(-1);
  return (
    <>
      <h3>Gulf export premium</h3>
      <select aria-label="Inland origin" value={state} onChange={(e) => set(e.target.value)}>
        {Object.keys(routes)
          .sort()
          .map((k) => (
            <option key={k}>{k}</option>
          ))}
      </select>
      <Stat label={state}>$ {fmt(a, 2)}</Stat>
      <Stat label="Louisiana Gulf">$ {fmt(b, 2)}</Stat>
      <Stat label="Difference" note={<Day day={day} />}>
        {signed(gap, 2)} $/bu
      </Stat>
      <small>Same-date bids. The gap also reflects quality and local demand.</small>
      <Reference source="corridor" />
    </>
  );
}

function JourneyDetail({ selected }) {
  const { view, go, lens } = useDesk();
  const d = view.records;
  const river = d.river;
  const latest = d.harvest?.at(-1);
  const progress = d.progress?.Soybean?.at(-1);
  const cash =
    d.cash?.find((row) => row.id === "soybeans" && row.place === "Central") ||
    d.cash?.find((row) => row.id === "soybeans");
  const rate = d.freight?.barge;
  const forecast = river?.forecast?.at(-1);
  switch (selected) {
    case "iowa":
      return (
        <>
          <h3>US growing season</h3>
          {latest && (
            <>
              <Trace series={d.harvest} label={latest[3] + " · harvested"} unit="%" />
              <Stat label="Five-year average" note={<Day day={latest[0]} />}>
                {latest[2]}%
              </Stat>
              <Reference url={latest[4]}>USDA crop progress</Reference>
            </>
          )}
          {progress && (
            <Stat label="US good or excellent" note={<Day day={progress[0]} />}>
              {progress[1]}%
            </Stat>
          )}
          <Row title="Crop health" note="Satellite greenness" onClick={() => lens("greenness")} />
          <Row title="Rain & temperature" onClick={() => lens("conditions")} />
        </>
      );
    case "cash":
      return (
        <>
          {cash && (
            <>
              <h3>{cash.place} Illinois</h3>
              <small>
                <Day day={cash.day} /> · ¢/bu
              </small>
              <Stat label="Cash bid">{fmt(cash.price, 2)}</Stat>
              <Stat label={cash.contract + " futures"}>{fmt(cash.settle, 2)}</Stat>
              <Stat label="Basis">{signed(cash.basis, 2)}</Stat>
            </>
          )}
          <Row title="Compare cash districts" onClick={() => lens("cash")} />
          <Row title="Crush spread" onClick={() => go("curves")} />
        </>
      );
    case "stl":
      return (
        <>
          {river && (
            <>
              <h3>Mississippi stage</h3>
              <Stat
                label={river.approval || "USGS"}
                note={river.stl[0].slice(0, 16).replace("T", " ") + " UTC"}
              >
                {fmt(river.stl[1], 2)} ft
              </Stat>
              <Reference source="river" />
            </>
          )}
          {rate && <Trace label="St. Louis freight" series={rate.slice(-26)} unit="$/ton" />}
          <Links keys={["barge", "lock", "riverSoy", "lowWater"]} />
          <Reference url="https://ndc.ops.usace.army.mil/ords/r/lpms/corps-locks/home">
            USACE lock queues
          </Reference>
        </>
      );
    case "memphis":
      return river ? (
        <>
          <h3>Mississippi stage</h3>
          <Trace
            label="Observed"
            series={river.memphis}
            unit="ft"
            detail={([day]) => <small>{day.slice(11, 16)} UTC · local gauge datum</small>}
          />
          {forecast && (
            <>
              <h3>NOAA forecast</h3>
              <Trace
                label="Outlook"
                series={river.forecast}
                unit="ft"
                detail={([day]) => <small>Valid {day.slice(0, 16).replace("T", " ")} UTC</small>}
              />
              <small>Issued {river.issued.slice(0, 16).replace("T", " ")} UTC</small>
            </>
          )}
          <small>Gauge height is relative to a local reference. It does not measure navigable depth.</small>
          <Reference source="memphis" />
        </>
      ) : (
        <Missing />
      );
    case "gulf":
      return (
        <>
          <Bids />
          <Links keys={["spread", "ocean", "soyFlow"]} />
          <Row title="All export regions" onClick={() => lens("shipments")} />
        </>
      );
    case "chinaRoute":
      return (
        <>
          {view.model.catalog.chinaFlow && <Inspection signal={view.model.catalog.chinaFlow} />}
          <Links keys={["chinaFlow"]} />
          <Sales />
        </>
      );
    case "brazilRoute":
      return (
        <>
          {d.brazil && <Trace label="Exports to China" series={d.brazil.slice(-25)} unit="t" />}
          <small>Monthly Brazilian customs data. US inspection weeks and shipment months differ.</small>
          <Reference source="brazil" />
          <Links keys={["brazil"]} />
        </>
      );
    default:
      return null;
  }
}
function Journey() {
  const { view, change, go, onHighlight } = useDesk();
  const selected = journey.find((n) => n.key === view.point);
  const index = journey.indexOf(selected);
  const select = (point) => change({ point });
  return (
    <>
      <h2>Field to port</h2>
      {selected ? (
        <>
          <button className="mk-back" onClick={() => select(null)}>
            ← All stops
          </button>
          <Row
            title={selected.name}
            note={selected.label}
            value={index + 1 + " / " + journey.length}
            onClick={() => select(null)}
          />
          <JourneyDetail key={selected.key} selected={selected.key} />
          <div className="md-next">
            <button disabled={index === 0} onClick={() => select(journey[index - 1]?.key)}>
              Previous
            </button>
            <button onClick={() => select(journey[index + 1]?.key || null)}>
              {index === journey.length - 1 ? "All stops" : "Next stop →"}
            </button>
          </div>
        </>
      ) : (
        <>
          <small>US soybeans · a schematic supply chain. Each stop has its own reporting period.</small>
          <div className="md-route">
            {journey.map((n, i) => (
              <button
                key={n.key}
                onClick={() => select(n.key)}
                onPointerEnter={() => onHighlight(n.key)}
                onPointerLeave={() => onHighlight(null)}
              >
                <b>{i + 1}</b>
                <span>
                  {n.name}
                  <small>{n.label}</small>
                </span>
              </button>
            ))}
          </div>
          <Links keys={["lowWater"]} />
          <Row title="Soybean crush" note="Beans, meal and oil" onClick={() => go("curves")} />
          <Sales />
        </>
      )}
    </>
  );
}

function PriceWindow({ signal }) {
  const { points, view, moveDate } = useDesk();
  if (!signal.previousDay || signal.change == null || !points.length || view.id !== signal.id) return null;
  const [first, last] = observationPrices(points, signal);
  if (!first) return null;
  const [name, , unit] = markets[signal.id];
  return (
    <details className="mk-block">
      <summary>
        {name} futures · <Change value={pct(last[1], first[1])} />
      </summary>
      <small>
        Same observation window. Reports can be published later. Changes in price can have other causes.
      </small>
      {[first, last].map(([date, value]) => (
        <Row
          key={date}
          title={<Day day={date} />}
          note="Show on chart"
          active={view.cursor === date}
          value={fmt(value, 4) + " " + unit}
          onClick={() => moveDate(date)}
        />
      ))}
    </details>
  );
}

function Signal({ signal }) {
  const { view, go, lens, change } = useDesk();
  const cursor = view.params.get("inspect");
  const r = atObservation(signal, cursor);
  const [day, v, more] = r.series.at(-1);
  const period = r.period || "week";
  const isPower = r.group === "Power";
  const isRefinery = r.group === "Refining";
  const extra =
    r.source === "inspections"
      ? "Rolling 4-week inspections"
      : r.source === "freight" && r.unit === "Index"
        ? "2017 = 100"
        : r.group;
  return (
    <>
      {(view.space !== "research" ||
        ["price", "table", "curve"].includes(view.params.get("studyMode"))) && (
        <>
          <h2>{r.name}</h2>
          <Trace
            label={extra}
            unit={r.unit}
            series={
              cursor && cursor < signal.series.at(-40)?.[0] ? signal.series : signal.series.slice(-40)
            }
            selectedDay={cursor}
            onInspect={(inspect) =>
              change({ inspect, date: inspect?.length === 10 ? inspect : null, range: "All" }, true)
            }
            change={r.change}
            decimals={r.unit === "t" ? 0 : 3}
          />
        </>
      )}
      {(view.space === "map" || view.params.get("studyMode") === "price") && (
        <small>
          {r !== signal && (
            <>
              Inspecting <Day day={day} /> · <Change value={r.change} /> ·{" "}
            </>
          )}
          {r.change == null ? "Previous reading" : "vs previous " + period} ·{" "}
          {fmt(r.compare, r.unit === "t" ? 0 : 3)} {r.unit} {r.previousDay && <Day day={r.previousDay} />}
        </small>
      )}
      <Reference
        source={r.source}
        url={r.source === "storage" ? view.records.storage[r.id].url : undefined}
      />
      {r.source === "ports" && (
        <section className="fs-card">
          <small>
            Exports · <Day day={r.day} />
          </small>
          <PortContext signal={r} fallback />
        </section>
      )}
      {r.source === "ports" && view.space === "map" && (
        <small>
          Estimated all-cargo export tonnage. Commodity links are geographic context. A port total cannot
          identify cargo.
        </small>
      )}
      {r.source === "maritime" && (
        <small>
          All vessel types combined. This measure counts passages, regardless of cargo.
          {r.series.length >= 12 && (
            <>
              {" "}
              Map baseline · 14 days vs prior 70 at the same rate{" "}
              <Change
                value={pct(
                  r.series.slice(-2).reduce((a, b) => a + b[1], 0),
                  r.series.slice(-12, -2).reduce((a, b) => a + b[1], 0) / 5,
                )}
              />
            </>
          )}
        </small>
      )}
      {r.window && <Inspection signal={r} />}
      {view.space === "map" ? (
        <PriceWindow signal={r} />
      ) : (
        view.params.get("studyMode") !== "price" && (
          <Row
            title="View price window"
            note={markets[r.id][1] + " futures"}
            onClick={() => change({ studyMode: "price", range: null }, false, "activity")}
          />
        )
      )}
      {r.key === "mine" && <Links keys={["escondida"]} />}
      {view.space === "research" &&
        !["storage", "mining", "fields", "ports", "maritime", "pipes"].includes(r.source) &&
        view.nodes.length > 0 && <Row title="Show on map" onClick={() => change({ space: null })} />}
      {r.key === "brazil" && (
        <Stat label="Customs value · FOB" note={<Day day={day} />}>
          $ {fmt(more / 1e6, 1)}M
        </Stat>
      )}
      {r.key === "book" && <Sales />}
      {r.key === "spread" && <Bids />}
      {r.key === "lock" && (
        <>
          <small>
            Weekly downstream volume through Mississippi Lock 27. Queue times are published separately.
          </small>
          <Reference url="https://ndc.ops.usace.army.mil/ords/r/lpms/corps-locks/home">
            USACE queue report
          </Reference>
        </>
      )}
      {r.key === "barge" && <Links keys={["lowWater"]} />}
      {isPower && (
        <>
          <Stat label="Average demand">{fmt(v, 0)} MW</Stat>
          <Stat label="Peak hourly demand">{fmt(more, 0)} MW</Stat>
          <small>
            Whole grid · {r.region}. Includes residential, industrial and commercial demand. Regional marker
            is approximate.
          </small>
          <h3>Largest sampled plants</h3>
          <Links
            keys={Object.keys(view.model.plants).filter((k) => view.model.plants[k].area === r.area)}
          />
        </>
      )}
      {isRefinery && (
        <>
          <Stat label="Crude input" note={"PADD " + r.key.split("-")[1]}>
            {fmt(more, 0)} kb/d
          </Stat>
          <small>
            Weekly operable capacity utilization for the district. Marker represents the region.
          </small>
          <Links keys={["refineries"]} />
        </>
      )}
      {r.season && <Season series={r.series} />}
      <Comparison signal={r} />
      {r.next && <Links keys={[r.next]} />}
      {["storage", "mining", "fields", "ports", "maritime", "pipes"].includes(r.source) && (
        <Row
          title={view.space === "research" ? "Show on map" : "Open map layer"}
          onClick={() =>
            lens(
              r.source,
              r.site ||
                (["ports", "maritime"].includes(r.source) ? r.key : r.key === "mine" ? "Escondida" : null),
              r.traffic,
            )
          }
        />
      )}
      {r.group === "Inspections" && (
        <Row title="Explore export regions" onClick={() => lens("shipments")} />
      )}
      <Row
        title={markets[view.id][0] + " reporting"}
        onClick={() => go("wire", view.id, { sub: view.id })}
      />
    </>
  );
}

function Site({ item }) {
  const { view, lens } = useDesk();
  const data = view.records;
  const series = data.fields?.find((r) => r.name === "Troll")?.series;
  return (
    <>
      <small>{item.label}</small>
      {view.space === "map" && <h2>{item.name}</h2>}
      {view.focus === "escondida" && (
        <Trace label="Monthly output" unit="t" series={view.model.catalog.mine?.series} />
      )}
      {view.focus === "troll" && series && (
        <>
          <Trace
            label="Saleable gas"
            unit="bn Sm³"
            series={series.map(([day, , value]) => [day, value])}
            decimals={4}
          />
          <Row title="Oil & gas fields" onClick={() => lens("fields")} />
        </>
      )}
      <p>{item.note}</p>
      <Reference url={item.url}>Company disclosure</Reference>
      <h3>Listed companies</h3>
      {Object.entries(item.companies).map(([ticker, role]) => (
        <Company key={ticker} ticker={ticker} role={role} />
      ))}
      <Links keys={item.links} />
    </>
  );
}
function Company({ ticker, role }) {
  const { go, view } = useDesk();
  return <Row title={titleOf(ticker, view.model)} note={role} value={ticker} onClick={() => go(ticker)} />;
}
function Plant({ item }) {
  const { view } = useDesk();
  const { month, url } = view.records.generation;
  return (
    <>
      <small>
        {item.state} · EIA plant {item.key.slice(6)}
      </small>
      <h2>{item.name}</h2>
      <Stat label="Nameplate capacity">{fmt(item.mw, 2)} MW</Stat>
      <Stat label="Largest fuel by MW">{item.primary}</Stat>
      <p>Reported entity · {item.operator}</p>
      <small>
        Operating generator inventory · <Day day={month} />. Installed capacity differs from actual
        generation.
      </small>
      <Reference source="generation" url={url} />
      <Links keys={["load-" + item.area, "powerMap"]} />
    </>
  );
}

function Retrospective({ item }) {
  const { view, points, moveDate, open } = useDesk();
  const { id, records: d, focus } = view;
  const e = events.find((r) => r.id === "escondida");
  const price = priceOn(points, item.day);
  return (
    <>
      <small>
        <Day day={item.day} /> · {item.label}
      </small>
      <h2>{item.name}</h2>
      <p>{item.note}</p>
      <Reference url={item.url || e.source}>Source</Reference>
      {focus === "lowWater" && (
        <>
          <Stat label="St. Louis barge" note="USDA · Oct 11, 2022">
            {fmt(d.freight?.barge.find((row) => row[0] === item.day)?.[1], 2)} $/ton
          </Stat>
          {d.corridor?.Iowa.filter((row) => row[0] >= "2022-10-07" && row[0] <= "2022-10-14").map(
            ([day, v]) => (
              <Stat key={day} label="Gulf over Iowa" note={<Day day={day} />}>
                {fmt(v, 2)} $/bu
              </Stat>
            ),
          )}
        </>
      )}
      {price && (
        <>
          <h3>{markets[id][0]} futures</h3>
          {[1, 5, 20].map((n) => {
            const move = study(points, item.day, n);
            return (
              move && (
                <Row
                  key={n}
                  title={n + " session" + (n === 1 ? "" : "s")}
                  note={<Day day={move.after[0]} />}
                  active={view.cursor === move.after[0]}
                  value={<Change value={move.move} />}
                  onClick={() => moveDate(move.after[0])}
                />
              )
            );
          })}
          <button className="mk-back" onClick={() => moveDate(price[0])}>
            View {price[0]} on chart
          </button>
          <small>Change from the benchmark on the event date. Contracts can roll over these windows.</small>
        </>
      )}
      {focus === "strike" && (
        <>
          <h3>Owner share prices</h3>
          {["2024-08-16", "2024-08-22"].map((day) => {
            const start = points.find((p) => p[0] === "2024-08-15"),
              end = points.find((p) => p[0] === day);
            return (
              start &&
              end && (
                <Stat key={day} label={"Copper · Aug 15 → " + day.slice(5)}>
                  <Change value={pct(end[1], start[1])} />
                </Stat>
              )
            );
          })}
          <small>From Aug 15 close through sessions 1 and 5, including Aug 16.</small>
          {["BHP", "RIO"].map((t) => (
            <div key={t}>
              <strong>{t}</strong>
              <FilingMove move={d.filings?.[t].strike} />
            </div>
          ))}
          <Row title="Replay the satellite view" onClick={() => open(e)} />
        </>
      )}
      <h3>Related evidence</h3>
      <Links keys={item.links} />
    </>
  );
}
export default function DeskSupply() {
  const { view, go, onHighlight } = useDesk();
  const { model, focus } = view;
  if (focus === "journey") return <Journey />;
  if (model.catalog[focus]) return <Signal signal={model.catalog[focus]} />;
  if (model.plants[focus]) return <Plant item={model.plants[focus]} />;
  if (Object.hasOwn(assets, focus)) return <Site item={assets[focus]} />;
  if (Object.hasOwn(history, focus)) return <Retrospective item={history[focus]} />;
  if (focus === "powerMap") {
    const rows = Object.values(model.plants).filter((r) =>
      (r.name + " " + r.area + " " + r.state + " " + r.operator)
        .toLowerCase()
        .includes(view.q.toLowerCase()),
    );
    return (
      <>
        <h2>Power plants</h2>
        <Search placeholder="Plant, operator, state or grid" />
        <small>
          Up to five largest plants by operating nameplate capacity per sampled US grid ·{" "}
          {view.records.generation?.month}
        </small>
        {Object.keys(grids).map((key) => {
          const matches = rows.filter((r) => r.area === key);
          if (!matches.length) return null;
          return (
            <section key={key}>
              <h3>{grids[key][0]}</h3>
              <Row title={key + " grid demand"} onClick={() => go("load-" + key)} />
              {matches.map((p) => (
                <Row
                  key={p.key}
                  title={p.name}
                  note={p.state + " · " + p.primary}
                  value={fmt(p.mw) + " MW"}
                  onHover={(v) => onHighlight(v ? p.key : null)}
                  onClick={() => go(p.key)}
                />
              ))}
            </section>
          );
        })}
        {!rows.length && <p>No matching plant.</p>}
        <Reference source="generation" />
      </>
    );
  }
  const nodes = Object.values(model.catalog);
  const groups = [...new Set(nodes.map((r) => r.group))];
  return (
    <>
      <h2>{view.panelTitle}</h2>
      {focus !== "refineries" && <Links keys={["journey", "powerMap", "refineries"]} />}
      {groups
        .filter((g) => focus !== "refineries" || g === "Refining")
        .map((g) => (
          <section key={g}>
            <h3>{g}</h3>
            {nodes
              .filter((r) => r.group === g)
              .map((r) => (
                <Row
                  key={r.key}
                  title={r.name}
                  note={<Day day={r.day} />}
                  value={
                    <>
                      {r.label}
                      <small>
                        <Change value={r.change} />
                      </small>
                    </>
                  }
                  onClick={() => go(r.key)}
                  onHover={(v) => onHighlight(v ? r.key : null)}
                />
              ))}
          </section>
        ))}
    </>
  );
}
