import { useState } from "react";
import { areas, amount, producers, share } from "./model.js";
import { observationPeriod, periodDate, profilePatch, observations, quote, underlying } from "./coverage.js";
import { Change, Line, Reference, Row } from "./DeskWidgets.jsx";
import { CountryFlag } from "./MarketSummary.jsx";
import MarketSelect from "./MarketSelect.jsx";

const orders = { high: "Top producers", low: "Lowest output", name: "A–Z" };
export default function OriginPanel({ view, region, change, selectOrigin }) {
  const { origin: a, code, records: d } = view;
  const [order, setOrder] = useState("high");
  const key = underlying(a.key);
  const stats = { [key]: region.values };
  const rows = region.values ? producers(key, stats) : [];
  if (order === "low") rows.reverse();
  if (order === "name") rows.sort((x, y) => areas[x].name.localeCompare(areas[y].name));
  const history = observations(a.key, d);
  const q = quote(a, d);
  return (
    <div className="sidebar-scroll mk-content md-content fs-details">
      <h2>{a.name}</h2>
      {q.day && (
        <div className="fs-card">
          <small>
            {a.label} · {periodDate(q.day, observationPeriod(a.key, d))}
          </small>
          <div className="fs-value">
            <b>
              {amount(q.value)} {a.unit}
            </b>{" "}
            <Change value={q.move} />
          </div>
          <Line series={history.slice(-63)} />
        </div>
      )}
      <button className="fs-open" onClick={() => change(profilePatch(a.key), false, "map")}>
        Research {a.name} →
      </button>
      <h3>
        {region.name} · {region.year}
      </h3>
      {code && (
        <Row
          title={areas[code].name}
          note={
            region.values?.[code] ? amount(region.values[code]) + " " + region.unit : "No reported output"
          }
          value="World"
          onClick={() => selectOrigin(null)}
        />
      )}
      <MarketSelect
        aria-label="Order producers"
        caption={orders[order]}
        value={order}
        onChange={(e) => setOrder(e.target.value)}
      >
        {Object.entries(orders).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </MarketSelect>
      <small>
        Share of world output · <Reference url={region.url}>{region.source}</Reference>
      </small>
      {rows.map((iso) => (
        <Row
          key={iso}
          title={
            <>
              <CountryFlag code={iso} /> {areas[iso].name}
            </>
          }
          value={share(key, iso, stats)}
          active={code === iso}
          onClick={() => selectOrigin(code === iso ? null : iso)}
        />
      ))}
    </div>
  );
}
