import { catalog } from "./coverage.js";
import StudyPanel from "./StudyPanel.jsx";
import { Row } from "./DeskWidgets.jsx";
import { PanelContext } from "./useDesk.js";
import { useContext, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { marketLink } from "../../services/marketLink.js";
import { markets, amount, dateLabel } from "./model.js";
import { signed, pct } from "./deskModel.js";
import { calendar, status, perps, replayStats, route } from "./research.js";
import { lensPatch } from "./intelligence.js";

import { monitorStore as store, savedMonitors as saved, followedMarkets, seriesFor } from "./research.js";
export function SaveMonitor({ name, view, coin, board, comparison, pending = false, compact = false }) {
  const [items, set] = useState(saved);
  const [error, fail] = useState(false);
  const search = marketLink(view.params.toString()).split("?")[1];
  const matches = (r) => (coin ? r.coin === coin : r.search === search);
  const exists = items.some(matches);
  function toggle() {
    const next = exists
      ? items.filter((r) => !matches(r))
      : [
          {
            name,
            comparison,
            search,
            coin,
            threshold: 1,
            base: coin && !status(board, coin, board?.received) ? board.quotes[coin].price : null,
          },
          ...items,
        ];
    try {
      localStorage.setItem(store, JSON.stringify(next));
      set(next);
    } catch {
      fail(true);
    }
  }
  return (
    <button
      title={
        (exists ? "Remove from Following · " : coin ? "Monitor contract · " : "Save comparison · ") + name
      }
      aria-label={
        (exists ? "Remove from Following · " : coin ? "Monitor contract · " : "Save comparison · ") + name
      }
      className="mr-save"
      disabled={pending}
      aria-pressed={exists}
      onClick={toggle}
    >
      {error
        ? "Storage unavailable"
        : compact && coin
          ? exists
            ? "Monitoring"
            : "Monitor"
          : exists
            ? "Saved to Following"
            : coin
              ? "Monitor contract"
              : "Save comparison"}
    </button>
  );
}
const schedules = {
  "EIA gas storage": ["gas", "10:30 am", "https://ir.eia.gov/ngs/schedule.html", 4],
  "EIA oil inventories": ["oil", "10:30 am", "https://www.eia.gov/petroleum/supply/weekly/schedule.php", 3],
  "USDA WASDE": [null, "Noon", "https://www.usda.gov/oce/commodity/wasde"],
  "CFTC positions": [
    null,
    "3:30 pm",
    "https://www.cftc.gov/MarketReports/CommitmentsofTraders/ReleaseSchedule/index.htm",
  ],
};
export function Schedule({ view, change, ids, nextOnly, title = "Global calendar" }) {
  const { records, id } = view;
  const dates = calendar(records, view.model.today);
  const list = dates.flatMap(({ name, day }) => {
    const [energy, usual, url, weekday] = schedules[name] || [];
    if (!url) return [];
    const wasde = name === "USDA WASDE";
    const applicable = energy
      ? [energy]
      : wasde
        ? ["soybeans", "wheat", "rice", "cotton"]
        : Object.keys(records.positioning || {});
    const available = applicable.filter((k) => !ids || ids.has(k));
    if (!available.length && ids) return [];
    const key = available.includes(id) ? id : available[0];
    const storage = records.storage?.[key]?.series;
    const exposure = records.positioning?.[key];
    const release = records.releases?.find((r) => r.values[key]);
    const series = energy ? storage?.slice(-2) : null;
    const prev = series?.[0],
      last = series?.at(-1);
    const values = release?.values[key];
    const label = key && markets[key][0];
    const reading = energy
      ? last &&
        prev && [
          last[0],
          amount(prev[1]) + " → " + amount(last[1]) + (energy === "oil" ? " thousand bbl" : " Bcf"),
        ]
      : wasde
        ? values && [
            release.day,
            label +
              " output " +
              amount(values[1]) +
              " → " +
              amount(values[2]) +
              (key === "cotton" ? " M bales" : " Mt"),
          ]
        : exposure && [
            exposure.day,
            label +
              " net " +
              amount(exposure.net - exposure.change) +
              " → " +
              amount(exposure.net) +
              " contracts",
          ];
    const time =
      weekday != null && new Date(day + "T12:00Z").getUTCDay() !== weekday
        ? "Holiday schedule"
        : "Usually " + usual + " ET";
    if (nextOnly)
      return (
        <a key={name} className="fs-release" target="_blank" rel="noreferrer" href={url}>
          <span>{dateLabel(day, false)}</span>
          <span>
            {name} ↗<small>{time}</small>
          </span>
        </a>
      );
    const patch =
      energy || wasde
        ? { ...lensPatch(energy ? "storage" : "releases"), commodity: key, space: null }
        : { ...route("curves", view), commodity: key, space: null };
    return (
      <div key={name} className="mr-release">
        <a href={url} target="_blank" rel="noreferrer">
          {name} ↗
        </a>
        <small>
          {dateLabel(day)} · {time}
        </small>
        {reading && (
          <button onClick={() => change(patch)}>
            <small>On file · {reading[0]}</small>
            {reading[1]} →
          </button>
        )}
      </div>
    );
  });
  if (nextOnly)
    return list.length ? (
      <>
        <h3>
          {dates.some((r) => r.day === view.model.today && list[0].key === r.name)
            ? "Scheduled today"
            : "Next release"}
        </h3>
        {list[0]}
      </>
    ) : null;
  return (
    <section className="mr-calendar">
      <h3>{title}</h3>
      {list.length ? list : <p>No scheduled releases for this selection.</p>}
    </section>
  );
}

function Comparison({ item, view, remove }) {
  const p = new URLSearchParams(item.search);
  const left = seriesFor(p.get("focus"), view.records);
  const right = seriesFor(p.get("vs"), view.records);
  const latest = left?.findLast(([day]) => right?.some((r) => r[0] === day));
  const current = latest && right.find((r) => r[0] === latest[0]);
  const savedPair = item.comparison;
  const since =
    latest &&
    savedPair &&
    latest[0] > savedPair[0] &&
    pct(latest[1], savedPair[1]) != null &&
    pct(current[1], savedPair[2]) != null
      ? pct(latest[1], savedPair[1]) - pct(current[1], savedPair[2])
      : null;
  return (
    <div className="mr-data">
      <Link to={marketLink(item.search)} state={{ marketParent: { label: "Following" } }}>
        {item.name} →
      </Link>
      <button onClick={remove} aria-label={"Remove " + item.name}>
        Remove
      </button>
      {savedPair && (
        <small>
          Saved · {savedPair[0]} · {amount(savedPair[1])} / {amount(savedPair[2])}
        </small>
      )}
      {latest && latest[0] !== savedPair?.[0] && (
        <small>
          {latest[0]} · {latest[1].toFixed(2)} / {current[1].toFixed(2)} USD{" "}
          {since != null && " · " + signed(since, 2) + " pp relative since saved"}
        </small>
      )}
    </div>
  );
}

export function Monitor({ view, board, history, watch, change }) {
  const [items, set] = useState(saved);
  const [error, fail] = useState(false);
  const { showPanel, detailsOpen, sheet } = useContext(PanelContext);
  const thresholdSelect = useRef(null);
  const [filter, setFilter] = useState("Everything");
  const [chosen, choose] = useState(null);
  const subjects = watch.rows
    .filter((r) => r.latest.value != null)
    .map(({ item, latest }) => ({
      key: item.key,
      name: item.name,
      value: item.threshold || 0,
      update: (threshold) => watch.edit(item.key, { threshold, seen: latest }),
    }));
  const contracts = items
    .filter((r) => r.coin)
    .map((r) => ({
      key: r.search,
      name: r.name,
      value: r.threshold,
      contract: true,
      update: (threshold) => edit(r, { threshold }),
    }));
  const alerts = [...subjects, ...contracts];
  const suggested = view.followOrigin || watch.current;
  const empty = !items.length && !watch.rows.length;
  const ids = followedMarkets(watch, items);
  const filters = {
    Everything: watch.rows.length + items.length,
    Updated: watch.unread,
    Markets: watch.rows.length,
    Contracts: contracts.length,
    Comparisons: items.length - contracts.length,
  };
  const activeFilter = filters[filter] ? filter : "Everything";
  const visible = (k) => activeFilter === "Everything" || activeFilter === k;
  const settingsFor =
    activeFilter === "Contracts"
      ? contracts
      : activeFilter === "Markets"
        ? subjects
        : activeFilter === "Comparisons"
          ? []
          : alerts;
  const selected = settingsFor.find((r) => r.key === chosen) || settingsFor[0];
  function settings(key, button) {
    choose(key);
    if (!detailsOpen) showPanel(true, { current: button });
    if (!sheet) requestAnimationFrame(() => thresholdSelect.current?.focus());
  }
  function edit(r, patch) {
    const next = items.flatMap((x) => (x !== r ? [x] : patch ? [{ ...r, ...patch }] : []));
    try {
      localStorage.setItem(store, JSON.stringify(next));
      set(next);
    } catch {
      fail(true);
    }
  }
  return (
    <>
      <StudyPanel title="Monitoring">
        {!empty &&
          Object.entries(filters).map(
            ([k, count]) =>
              count > 0 && (
                <Row
                  key={k}
                  title={k}
                  value={count}
                  active={k === activeFilter}
                  onClick={() => {
                    setFilter(k);
                    if (sheet) showPanel(false);
                  }}
                />
              ),
          )}
        {selected && (
          <section className="fs-card fs-settings">
            <label>
              Movement alert
              <select
                value={selected.key}
                aria-label="Alert subject"
                onChange={(e) => choose(e.target.value)}
              >
                {settingsFor.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Threshold
              <select
                ref={thresholdSelect}
                aria-label={"Alert for " + selected.name}
                value={selected.value}
                onChange={(e) => selected.update(Number(e.target.value))}
              >
                {(selected.contract ? [0.5, 1, 2, 3, 5, 10] : [0, 1, 3, 5, 10]).map((n) => (
                  <option key={n} value={n}>
                    {n ? n + "% in either direction" : "Any change"}
                  </option>
                ))}
              </select>
            </label>
            <small>
              {selected.contract
                ? "Measured from the contract baseline."
                : "Measured from the last acknowledged reading. Changing this threshold marks the current reading as read. Filings always appear."}
            </small>
          </section>
        )}
        <p>
          Saved on this device. Market changes are measured since you marked them read.
          {items.some((r) => r.coin) &&
            " Contract alerts check every four seconds while Following is open and connected."}
        </p>
        <small>Saved findings are in the FISAR menu.</small>
      </StudyPanel>
      {watch.error && <p role="alert">Storage unavailable. Changes last for this tab only.</p>}
      {error && <p role="alert">Could not save changes.</p>}
      {sheet && !empty && activeFilter === "Everything" && (
        <section className="fm-digest">
          <div>
            <strong>
              {watch.unread
                ? watch.unread + " updated"
                : view.feedError || view.deskError
                  ? "Updates unavailable"
                  : "Up to date"}
            </strong>
            <button
              onClick={() =>
                change({ ...lensPatch(null), space: "briefing", brief: "saved" }, false, "Following")
              }
            >
              Briefing →
            </button>
          </div>
          <Schedule {...{ view, change, ids }} nextOnly />
        </section>
      )}
      {(visible("Markets") || visible("Updated")) && watch.rows.length > 0 && (
        <div className="mr-row">
          <h3>Markets{!sheet && " · " + watch.unread + " updated"}</h3>
          {watch.unread > 0 && <button onClick={watch.mark}>Mark all read</button>}
        </div>
      )}
      {watch.rows
        .filter((r) => visible("Markets") || (visible("Updated") && r.unread))
        .sort((a, b) => Number(b.unread) - Number(a.unread))
        .map(({ item, latest, updates, unread, move }) => (
          <div key={item.key} className="mr-data">
            <button
              onClick={() =>
                change(
                  item.focus
                    ? route(item.focus, view)
                    : {
                        ...lensPatch(null, item.code),
                        commodity: item.id,
                        space: item.code ? null : "research",
                      },
                  false,
                  "Following",
                )
              }
            >
              {item.name} →
            </button>
            <span>
              {latest.value != null ? (
                <>
                  {item.seen?.value != null &&
                    item.seen.value !== latest.value &&
                    amount(item.seen.value) + " → "}
                  {amount(latest.value)}{" "}
                  {item.focus
                    ? catalog[item.focus]?.unit ||
                      view.model.catalog[item.focus]?.unit ||
                      (view.records.securities?.[item.focus] ? "USD" : "")
                    : markets[item.id][2]}{" "}
                  {move != null && unread ? signed(move, 2) + "%" : ""}
                </>
              ) : (
                markets[item.id][0]
              )}
            </span>
            <small>
              {latest.day && latest.day + " · "}
              {!item.focus && !item.code && view.records.quotes?.[item.id]?.fetched && (
                <span>Snapshot {view.records.quotes[item.id].fetched.slice(11, 16)} UTC · </span>
              )}
              {unread
                ? updates
                    .map((k) => (k === "story" ? "New reporting" : k === "reading" ? "New reading" : k))
                    .join(" · ")
                : "Up to date"}
            </small>
            {latest.value != null && (
              <button
                aria-label={"Edit alert for " + item.name}
                onClick={(e) => settings(item.key, e.currentTarget)}
              >
                Alert · {item.threshold ? item.threshold + "%" : "Any change"}
              </button>
            )}
            <button aria-label={"Unfollow " + item.name} onClick={() => watch.remove(item.key)}>
              Unfollow
            </button>
            {unread && <button onClick={() => watch.edit(item.key, { seen: latest })}>Mark read</button>}
          </div>
        ))}
      {visible("Comparisons") && items.some((r) => !r.coin) && <h3>Comparisons</h3>}
      {items
        .filter((r) => visible("Comparisons") && !r.coin)
        .map((r) => (
          <Comparison key={r.search} item={r} view={view} remove={() => edit(r, null)} />
        ))}
      {visible("Contracts") && items.some((r) => r.coin) && (
        <>
          <h3>Monitored contracts</h3>
          <small>
            {board?.received
              ? "Checked " + new Date(board.received).toISOString().slice(11, 19) + " UTC"
              : "Waiting for eligible quotes"}
          </small>
        </>
      )}
      {items
        .filter((r) => visible("Contracts") && r.coin)
        .map((r) => {
          const flag = r.coin && status(board, r.coin, board?.received);
          const price = board?.quotes?.[r.coin]?.price;
          const move = !flag && price ? pct(price, r.base) : null;
          const week = history?.[r.coin]?.weeks?.[0];
          const stats = week && replayStats(week);
          return (
            <div key={r.search} className="mr-data">
              <Link to={marketLink(r.search)} state={{ marketParent: { label: "Following" } }}>
                {r.name} →
              </Link>
              <button onClick={() => edit(r, null)} aria-label={"Remove " + r.name}>
                Remove
              </button>
              {r.coin && (
                <>
                  <small>
                    {flag
                      ? "Alerts paused · " + flag
                      : r.base
                        ? amount(r.base) +
                          " → " +
                          amount(price) +
                          " " +
                          perps[r.coin][1] +
                          " · " +
                          signed(move, 2) +
                          "%"
                        : "Set a fresh baseline to start alerts"}
                  </small>
                  {move != null && Math.abs(move) >= r.threshold && (
                    <b role="status" className="mr-warn">
                      Moved {signed(move, 2)}%
                    </b>
                  )}
                  <button
                    aria-label={"Edit alert for " + r.name}
                    onClick={(e) => settings(r.search, e.currentTarget)}
                  >
                    Alert · {r.threshold}%
                  </button>
                  <button disabled={!!flag} onClick={() => edit(r, { base: price })}>
                    Set baseline
                  </button>
                  {week && (
                    <button
                      onClick={() => change({ contract: r.coin, studyMode: "weekend", weekend: week.fri })}
                    >
                      {week.fri} ·{" "}
                      {stats.perp == null ? "Weekend pending" : "Perp " + signed(stats.perp, 2) + "%"} ·{" "}
                      {stats.future == null ? "Awaiting reopen" : "Reopen " + signed(stats.future, 2) + "%"}
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      {empty && (
        <div className="fs-empty">
          <div>
            <h3>Track market changes</h3>
            <p>
              Follow a market for new readings and reporting. Save comparisons and monitor contracts from
              Research.
            </p>
          </div>
          <button onClick={() => watch.toggle(suggested)}>+ Follow {suggested.name}</button>
        </div>
      )}
      {!empty && <Schedule {...{ view, change }} ids={ids} title="Followed releases" />}
      <details className="mr-note">
        <summary>Global calendar</summary>
        <Schedule {...{ view, change }} title="All releases" />
      </details>
    </>
  );
}
