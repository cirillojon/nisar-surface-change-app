import { catalog, chains, periodDate, isAdditional, moreRows, profilePatch } from "./coverage.js";
import { useContext, useState, useRef } from "react";
import { Info, Search } from "lucide-react";
import { useBenchmark } from "./useMarketFeeds.js";
import MarketSelect from "./MarketSelect.jsx";
import StudyPanel from "./StudyPanel.jsx";
import MarketPeek from "./MarketPeek.jsx";
import { PanelContext } from "./useDesk.js";
import {
  themes,
  assets,
  history as events,
  instruments,
  macro,
  priorReading,
  pct,
  annualSeries,
  titleOf,
} from "./deskModel.js";
import { CommodityMark } from "./MarketSummary.jsx";
import { lensPatch } from "./intelligence.js";
import { markets, amount, areas, quoteTiming } from "./model.js";
import { tableGroup, dailyMove, route, seriesFor, perps, status } from "./research.js";
import { Change, Day, Row, Reference, Stat } from "./DeskWidgets.jsx";

const categories = {
  all: "All markets",
  commodities: "Commodities",
  companies: "Companies",
  funds: "Funds",
  macro: "Macro",
  physical: "Physical",
  curves: "Futures",
  filings: "Disclosures",
  perps: "Perpetuals",
};
function readings(view, key, board, history) {
  const d = view.records;
  if (key === "commodities")
    return Object.entries(markets).map(([id, [name, benchmark, unit]]) => {
      const q = d.quotes?.[id];
      return [
        name + " · " + benchmark,
        q?.day,
        q?.price,
        unit,
        pct(q?.price, q?.previous),
        !q ? "No quote" : q.cached ? "Archived" : "1 session",
        { ...lensPatch(null), commodity: id, space: "research", studyMode: "price", range: null },
      ];
    });
  if (key === "physical")
    return Object.values(view.model.catalog).map((r) => [
      r.name,
      r.day,
      r.value,
      r.unit,
      r.change,
      r.source === "ports" ? "All cargo · week" : r.period || "week",
      route(r.key, view),
    ]);
  if (key === "curves")
    return Object.entries(d.strips || {}).flatMap(([id, strip]) =>
      strip.curve.map(([month, symbol, value], i) => [
        markets[id][0] + " · " + symbol,
        strip.day,
        value,
        markets[id][2],
        pct(value, strip.curve[0][2]),
        i ? "vs nearest" : "nearest",
        { ...route("curves", view), commodity: id, maturity: month, studyMode: "curve" },
      ]),
    );
  if (key === "filings")
    return Object.entries(d.filings || {}).flatMap(([ticker, d]) =>
      d.reports.map((r) => [
        ticker + " · " + r.form,
        r.date,
        r.move?.[1]?.[1],
        "USD",
        pct(r.move?.[1]?.[1], r.move?.[0]?.[1]),
        "1 session",
        { ...route(ticker, view), date: r.date, sub: "63" },
      ]),
    );
  if (key === "perps")
    return Object.entries(perps).map(([coin, [name, unit]]) => {
      const q = board?.quotes?.[coin],
        flag = status(board, coin, board?.received);
      return [
        name + " · " + coin,
        q?.tradeAt ? new Date(q.tradeAt).toISOString() : null,
        q?.price,
        unit,
        dailyMove(history?.[coin]?.bars, board?.received),
        flag || "Recent trade",
        { studyMode: "perp", contract: coin },
      ];
    });
  return Object.keys(key === "macro" ? macro : instruments)
    .filter((k) => key === "macro" || !!instruments[k][2] === (key === "funds"))
    .map((k) => {
      const s = seriesFor(k, d),
        [day, v] = s?.at(-1) || [],
        prior = priorReading(k, s);
      return [
        (macro[k] ? "" : k + " · ") + titleOf(k, view.model),
        day,
        v,
        macro[k]?.[1] || "USD",
        macro[k]?.[1] === "%" ? null : pct(v, prior),
        annualSeries.has(k) ? "YoY" : macro[k]?.[1] === "%" ? "rate" : "1 session",
        route(k, view),
      ];
    });
}
function Directory({ view, group, options, select, change, watch, rows }) {
  function go(key) {
    change(route(key, view), false, view.home ? null : "table");
  }
  return (
    <StudyPanel title="Market groups">
      <MarketPeek view={view} change={change} initial="VIX" parent={view.home ? null : "table"} />
      <nav aria-label="Market groups">
        {options.map((k) => (
          <Row
            key={k}
            title={categories[k]}
            value={k === group ? rows.length : undefined}
            active={k === group}
            onClick={() => select(k)}
          />
        ))}
      </nav>
      {group === "macro" && <small>Rates, inflation, dollar & volatility</small>}
      {group === "physical" && <small>Published readings · periods vary</small>}
      {watch?.rows.length > 0 && (
        <>
          <h3>Following</h3>
          {watch.rows.slice(0, 3).map(({ item }) => (
            <Row
              key={item.key}
              title={item.name}
              note={item.code ? "Show on map" : undefined}
              onClick={() =>
                item.focus
                  ? go(item.focus)
                  : change(
                      {
                        ...lensPatch(null, item.code),
                        commodity: item.id,
                        space: item.code ? null : "research",
                        studyMode: item.code ? null : "price",
                      },
                      false,
                      view.home ? null : "table",
                    )
              }
            />
          ))}
        </>
      )}
      <details className="mk-block">
        <summary>Themes</summary>
        {Object.entries(themes).map(([key, [name]]) => (
          <Row key={key} title={name} onClick={() => go(key)} />
        ))}
      </details>
      <details className="mk-block">
        <summary>Supply chains</summary>
        {chains.map((path) => (
          <Row
            key={path.root}
            title={path.name}
            onClick={() => change({ ...profilePatch(path.root, "exposure"), path: path.root })}
          />
        ))}
      </details>
      <details className="mk-block">
        <summary>Facilities & routes</summary>
        {["journey", ...Object.keys(assets), "powerMap", "refineries", "chain", "stake", "rules"].map(
          (key) => (
            <Row title={titleOf(key, view.model)} key={key} onClick={() => go(key)} />
          ),
        )}
      </details>
      <details className="mk-block">
        <summary>Past disruptions</summary>
        {Object.entries(events).map(([key, r]) => (
          <Row key={key} title={r.name} note={r.day} onClick={() => go(key)} />
        ))}
      </details>
    </StudyPanel>
  );
}

// A feed snapshot can precede the current price study within the same session.
function SnapshotTime({ quote, compact = false }) {
  const retrieved = Date.parse(quote?.fetched);
  if (!Number.isFinite(retrieved)) return null;
  const iso = new Date(retrieved).toISOString();
  return (
    <small
      className="mr-snapshot"
      title={"Snapshot retrieved " + iso.slice(0, 10) + " " + iso.slice(11, 16) + " UTC"}
    >
      {(!compact || iso.slice(0, 10) === quote.day) && "Snapshot · "}
      {iso.slice(0, 10) !== quote.day && (
        <>
          <Day day={iso.slice(0, 10)} /> ·{" "}
        </>
      )}
      {iso.slice(11, 16)} UTC
    </small>
  );
}
// Directory rows and alerts share a snapshot. Keep any later study price
// separate so opening a row never changes its sort order or alert baseline.
function QuoteDetails({ id, quote }) {
  const { detailsOpen, active } = useContext(PanelContext);
  const query = useBenchmark(id, active && detailsOpen);
  const [day, price] = query.data?.points?.at(-1) || [];
  const newer =
    day &&
    quote &&
    (day > quote.day ||
      (day === quote.day &&
        price !== quote.price &&
        Date.parse(query.data.fetched) > Date.parse(quote.fetched)));
  return (
    <>
      <SnapshotTime quote={quote} />
      {newer && (
        <>
          <Stat label="Price study">
            {amount(price)} {markets[id][2]}
          </Stat>
          <small>
            <Day day={day} /> · {quoteTiming(query)}
          </small>
        </>
      )}
    </>
  );
}

function awaitingRecord(view, group, patch) {
  if (isAdditional(patch.focus)) return view.coveragePending;
  if (group === "commodities") return view.pending;
  return ["companies", "funds", "macro"].includes(group) && view.deskPending;
}

function RecordDetails({ row, view, reset, open }) {
  const [name, day, v, unit, move, note, patch, group, key, pending] = row;
  const signal = view.model.catalog[patch.focus];
  const curve = patch.maturity && view.records.strips[patch.commodity];
  const profile = patch.studyMode === "profile";
  const subject = patch.focus || patch.commodity;
  const source =
    view.records.benchmarks?.[patch.focus]?.source ||
    {
      perps: "Hyperliquid",
      filings: "SEC filings · Yahoo Finance closes",
      macro: view.records.volatility?.[patch.focus] ? "Cboe" : "FRED",
      commodities: ["palm", "lithium"].includes(patch.commodity) ? "Sina Finance" : "Yahoo Finance",
      curves: "Yahoo Finance",
      companies: "Yahoo Finance",
      funds: "Yahoo Finance",
    }[group];
  return (
    <StudyPanel title="Record details" identity={key}>
      <button className="mk-back" onClick={reset}>
        ← Market groups
      </button>
      <div className="fs-card">
        <small>{categories[group]}</small>
        <strong>{name}</strong>
        <div className="fs-value">
          <b>
            {amount(v)} {unit}
          </b>{" "}
          <Change value={move} />
        </div>
      </div>
      <Stat label={group === "filings" ? "Filed" : "As of"}>
        {day ? (
          ["Monthly", "Annual"].includes(note) ? (
            periodDate(day, note)
          ) : (
            <Day day={day} />
          )
        ) : pending ? (
          "Loading…"
        ) : (
          "Unavailable"
        )}
      </Stat>
      {group === "commodities" && (
        <QuoteDetails id={patch.commodity} quote={view.records.quotes?.[patch.commodity]} />
      )}
      {patch.contract && day && (
        <small>
          {day.slice(11, 19)} UTC · {note}
        </small>
      )}
      {signal?.code && <Stat label="Location">{areas[signal.code]?.name || signal.code}</Stat>}
      {curve && (
        <>
          <Stat label="Delivery">{patch.maturity}</Stat>
          <Stat label="Nearest">{curve.curve[0][1]}</Stat>
        </>
      )}
      <p>
        {profile
          ? "Change vs previous observation"
          : signal
            ? (signal.source === "ports" ? "All cargo · " : "") +
              (signal.period || "Week") +
              " vs prior period" +
              (signal.previousDay ? " ending " + signal.previousDay : "")
            : curve
              ? "Change vs nearest delivery price"
              : patch.contract
                ? "Completed hourly closes 24 hours apart"
                : group === "filings"
                  ? "First matched close vs previous session"
                  : note === "rate"
                    ? "Published rate, in percent"
                    : note === "YoY"
                      ? "Same month a year earlier"
                      : "Previous available session"}
      </p>
      {signal ? <Reference source={signal.source} /> : <small>{source}</small>}
      {!profile && ["companies", "funds", "commodities", "macro"].includes(group) && catalog[subject] && (
        <button className="mk-back" onClick={() => open(profilePatch(subject))}>
          Research profile →
        </button>
      )}
      <button className="fs-open" data-return={key} onClick={() => open(patch)}>
        Open{" "}
        {profile
          ? "research profile"
          : patch.contract
            ? "perpetual"
            : curve
              ? "curve"
              : signal
                ? "activity"
                : "price study"}{" "}
        →
      </button>
    </StudyPanel>
  );
}
function RowName({ name }) {
  const split = name.indexOf(" · ");
  if (split < 0) return name;
  return (
    <span>
      {name.slice(0, split)}
      <span className="mr-subtle">{name.slice(split)}</span>
    </span>
  );
}

export default function ResearchTable({ view, change, board, history, fixed, disabled, watch }) {
  const { params } = view;
  const { showPanel, detailsOpen, sheet } = useContext(PanelContext);
  const [preview, setPreview] = useState(null);
  const tools = useRef(null);
  function select(k) {
    setPreview(null);
    change({ group: k, filter: null, order: null }, true);
    if (sheet) showPanel(false);
    requestAnimationFrame(() => {
      tools.current?.scrollIntoView({ block: "start" });
      if (sheet) tools.current?.querySelector("input")?.focus({ preventScroll: true });
    });
  }
  function open(patch) {
    change(patch, false, view.home ? null : "table");
  }

  const key = fixed || tableGroup(view);
  const group = Object.hasOwn(categories, key) && !(disabled && key === "perps") ? key : "companies";
  const [draft, setDraft] = useState(null);
  const search = draft ?? params.get("filter") ?? "";
  const live = group === "perps";
  const active = (patch) =>
    !view.home &&
    (patch.contract
      ? patch.contract === params.get("contract")
      : patch.maturity
        ? patch.commodity === view.id &&
          (params.get("maturity") || view.records.strips?.[view.id]?.curve?.[0]?.[0]) === patch.maturity
        : patch.commodity && !patch.focus
          ? params.has("commodity") && patch.commodity === view.id && !view.focus
          : patch.focus === view.focus);
  const options = Object.keys(categories).filter((k) => !disabled || k !== "perps");
  const data = (group === "all" ? options.slice(1) : [group]).flatMap((g) =>
    [...readings(view, g, board, history), ...moreRows(g, view.records)].map((row, i) => [
      ...row,
      g,
      "row-" + g + "-" + encodeURIComponent(row[0]) + "-" + (g === "filings" ? row[1] + "-" + i : ""),
      !row[1] && awaitingRecord(view, g, row[6]),
    ]),
  );
  const hasChanges = data.some((r) => Number.isFinite(r[4]));
  const hasReturns = live && hasChanges;
  const boardDay = board?.received ? new Date(board.received).toISOString().slice(0, 10) : null;
  const columns = [
    [0, "Subject"],
    [1, "As of"],
    [2, "Value"],
    ...(live ? [...(hasReturns ? [[4, "24h"]] : []), [5, "Status"]] : [[4, "Change"]]),
  ];
  const [order, dir] = (params.get("order") || "").split(",");
  const col = columns.some(([i]) => String(i) === order && (i !== 4 || hasChanges)) ? Number(order) : 0;
  const direction = dir === "-1" ? -1 : 1;
  function sort(i) {
    const next = col === i ? -direction : i === 5 || !i ? 1 : -1;
    change({ order: [i, next].join(",") }, true);
  }
  const statuses = ["Recent trade", "Thin market", "Quote stale", "Last trade stale", "Feed paused"];
  const rows = data
    .filter(([name]) => name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => {
      if (!params.has("order") && active(a[6]) !== active(b[6])) return active(a[6]) ? -1 : 1;
      if (a[col] == null || b[col] == null) return Number(a[col] == null) - Number(b[col] == null);
      if (col === 5)
        return (
          direction *
          ((statuses.indexOf(a[col]) + 1 || 10) - (statuses.indexOf(b[col]) + 1 || 10) ||
            a[col].localeCompare(b[col]))
        );
      return direction * (typeof a[col] === "string" ? a[col].localeCompare(b[col]) : a[col] - b[col]);
    });
  const inspected = rows.find((r) => r[8] === preview);
  const selected = inspected || rows.find((r) => active(r[6]));
  const directory = !fixed && !inspected && (view.home || !selected || preview === "groups");
  return (
    <>
      {!fixed &&
        (directory ? (
          <Directory {...{ view, group, options, select, change, watch, rows }} />
        ) : (
          <RecordDetails row={selected} view={view} reset={() => setPreview("groups")} open={open} />
        ))}
      <div className="fm-directory">
        <div ref={tools} className="mr-row fs-table-tools">
          {!fixed && view.home && detailsOpen && !sheet && directory ? (
            <h3>{categories[group]}</h3>
          ) : (
            !fixed && (
              <MarketSelect
                caption={categories[group]}
                aria-label="Table group"
                value={group}
                onChange={(e) => {
                  select(e.target.value);
                }}
              >
                {Object.entries(categories)
                  .filter(([k]) => options.includes(k))
                  .map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
              </MarketSelect>
            )
          )}
          <div className="mr-sort" hidden={!rows.length}>
            <MarketSelect
              caption={col === 0 ? "Name" : col === 1 ? "Date" : columns.find(([i]) => i === col)[1]}
              aria-label="Sort by"
              value={col}
              onChange={(e) => sort(Number(e.target.value))}
            >
              {columns.map(([i, title]) => (
                <option key={i} value={i} disabled={i === 4 && !hasChanges}>
                  {title}
                </option>
              ))}
            </MarketSelect>
            <button
              aria-label={direction === 1 ? "Sort descending" : "Sort ascending"}
              onClick={() => sort(col)}
            >
              {direction === 1 ? "↑" : "↓"}
              <span>{direction === 1 ? " Ascending" : " Descending"}</span>
            </button>
          </div>

          <div className="fm-filter" data-filtered={!!search || undefined}>
            <Search aria-hidden="true" size={17} />
            <input
              type="search"
              autoCorrect="off"
              autoCapitalize="none"
              enterKeyHint="search"
              aria-label="Filter table"
              placeholder="Filter rows"
              value={search}
              maxLength={80}
              onBlur={() => setDraft(null)}
              onChange={(e) => {
                setDraft(e.target.value);
                setPreview("groups");
                change({ filter: e.target.value }, true);
              }}
            />

            {search && (
              <small role="status">
                {rows.length} / {data.length}
              </small>
            )}
          </div>
        </div>
      </div>
      <div className="mr-scroll-table" hidden={!rows.length}>
        <table className="mr-table" data-group={group}>
          <thead>
            <tr>
              {columns.map(([i, title]) => (
                <th
                  key={i}
                  aria-sort={col === i ? (direction === 1 ? "ascending" : "descending") : undefined}
                >
                  <button disabled={i === 4 && !hasChanges} onClick={() => sort(i)}>
                    {title}
                    {col === i ? (direction === 1 ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, day, v, unit, move, note, patch, category, key, pending]) => (
              <tr
                data-return={key}
                aria-busy={pending || undefined}
                aria-current={selected?.[8] === key ? "true" : undefined}
                key={key}
                onClick={() => open(patch)}
              >
                <td>
                  <div className={fixed ? undefined : "fs-row-subject"}>
                    <button>
                      {patch.commodity && patch.studyMode === "price" && !patch.focus && (
                        <CommodityMark id={patch.commodity} />
                      )}
                      <RowName name={name} />
                    </button>
                    {!fixed && (
                      <button
                        className="fs-inspect"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreview(key);
                          if (!detailsOpen) showPanel(true, { current: e.currentTarget });
                        }}
                        title="Inspect record"
                        aria-label={"Details for " + name}
                        aria-controls="workspace-panel"
                      >
                        <Info size={15} />
                      </button>
                    )}
                  </div>
                </td>
                <td
                  className={patch.contract && boardDay && day?.startsWith(boardDay) ? "mr-today" : undefined}
                >
                  {day ? (
                    <>
                      {["Monthly", "Annual"].includes(note) ? periodDate(day, note) : <Day day={day} />}
                      {patch.contract && (
                        <small
                          className="mr-trade-time"
                          title={day.slice(0, 10) + " " + day.slice(11, 19) + " UTC"}
                        >
                          {day.slice(11, 19)} UTC
                        </small>
                      )}
                      {category === "commodities" && (
                        <SnapshotTime compact quote={view.records.quotes?.[patch.commodity]} />
                      )}
                    </>
                  ) : pending ? (
                    "Loading…"
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  <span className="mr-amount">{amount(v)}</span>
                  {unit === "%" ? "" : " "}
                  <small>{unit}</small>
                </td>
                {live && hasReturns && <td>{move == null ? "—" : <Change value={move} />}</td>}
                <td>
                  {!live && <Change value={move} />}
                  {!pending && <small>{note}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p role="status">
          No matching records.{" "}
          {search && (
            <button
              className="mr-return"
              onClick={() => {
                setDraft(null);
                change({ filter: null }, true);
                tools.current?.querySelector("input")?.focus();
              }}
            >
              Clear filter
            </button>
          )}
        </p>
      )}
      <p hidden={!rows.length}>
        {
          {
            commodities:
              "Yahoo Finance & Sina · benchmark snapshots against the prior session. Open for the latest available quote.",
            companies: "Yahoo Finance · delayed USD closes",
            funds: "Yahoo Finance · delayed USD closes",
            curves: "Yahoo Finance · prices by delivery month",
            macro: "FRED and Cboe · published values",
            physical: "Open a reading for its source and reporting window.",
            filings: "SEC filing date and first matched close. Publication may follow trading.",
            all: "Mixed units and periods. Open each record for its source.",
            perps:
              "Hyperliquid · last trades in UTC." +
              (hasReturns ? " 24h uses completed hourly closes exactly one day apart." : ""),
          }[group]
        }
      </p>
    </>
  );
}
