import StudyPanel from "./StudyPanel.jsx";
import { markets, dateLabel } from "./model.js";
import { perps, deliveryMonth, replayStats, hour, route, matching } from "./research.js";
import { instruments, macro } from "./deskModel.js";
import { lensPatch } from "./intelligence.js";
import { Row, Stat } from "./DeskWidgets.jsx";

export function ContractDetails({ coin, view, change, board, history, disabled }) {
  const [name, unit, parent] = perps[coin] || [];
  const replay = view.params.get("studyMode") === "weekend";
  const ticker = coin ? coin.split(":")[1] : view.focus;
  const listed = Object.hasOwn(instruments, ticker);
  const indicator = !coin && Object.hasOwn(macro, ticker);
  const series = listed || indicator ? ticker : parent && matching(parent) === coin ? parent : null;
  const weeks = history?.[coin]?.weeks || [];
  const date = view.params.get("weekend");
  const week = date ? weeks.find((w) => w.fri === date) : weeks[0];
  const missing = week
    ? Math.max(0, Math.round((week.end - week.bars[0][0]) / hour) - week.bars.length)
    : 0;
  const matches = weeks.filter((w) => {
    const stats = replayStats(w);
    return stats.future != null && stats.perp != null;
  });
  const month = board?.quotes?.[coin]?.month;
  const underlying = series || (!coin ? view.id : null);
  return (
    <StudyPanel title={replay ? "Replay details" : "Contract details"} identity={coin || "none"}>
      {name && (
        <section className="fs-card">
          <small>Hyperliquid · {coin}</small>
          <strong>{name}</strong>
          <Stat label="Quote unit">{unit}</Stat>
          {replay && week ? (
            <>
              <Stat label="Friday close">{dateLabel(week.fri, false)}</Stat>
              <Stat label="Matched delivery">{week.symbol}</Stat>
              <small>Reopen · {new Date(week.end).toISOString().slice(0, 16).replace("T", " ")} UTC</small>
            </>
          ) : (
            !replay && month && <Stat label="Delivery">{deliveryMonth(month)}</Stat>
          )}
        </section>
      )}
      {replay && week ? (
        <>
          <div className="fs-stats">
            <span>
              <strong>{week.bars.length}</strong>Hourly bars
            </span>
            <span>
              <strong>{missing}</strong>
              {missing === 1 ? "Missing hour" : "Missing hours"}
            </span>
          </div>
          <small>
            {matches.length} of {weeks.length} weekends have both returns. Friday baselines are measured
            separately.
          </small>
          {coin === "xyz:BRENTOIL" && <p>NYMEX BZ is the Brent comparator.</p>}
        </>
      ) : (
        !replay &&
        name && (
          <p>
            {series
              ? "The perpetual and daily benchmark trade on separate markets. Their prices and session times can differ."
              : parent
                ? "The linked commodity is regional context only."
                : "No matching daily benchmark in this workspace."}
          </p>
        )
      )}
      <h3>Related markets</h3>
      {underlying && (
        <Row
          title={
            indicator
              ? macro[ticker][0]
              : listed
                ? ticker + " daily price"
                : markets[underlying][1] + " futures"
          }
          note={indicator ? "Published series" : "Daily benchmark"}
          onClick={() =>
            change(
              !coin
                ? { studyMode: "price", weekend: null }
                : listed
                  ? route(ticker, view)
                  : { ...lensPatch(null), commodity: underlying, studyMode: "price" },
              false,
              replay ? "weekend" : "perpetual",
            )
          }
        />
      )}
      {parent && (
        <Row
          title="Show on map"
          note={markets[parent][0] + " production"}
          onClick={() => change({ ...lensPatch(null), space: null, commodity: parent })}
        />
      )}
      {!disabled && coin && (replay || weeks.length > 0) && (
        <Row
          title={replay ? "Open perpetual" : "Weekend replays"}
          onClick={() => change({ studyMode: replay ? "perp" : "weekend", contract: coin })}
        />
      )}
      <Row
        title="Browse markets"
        onClick={() =>
          change({ studyMode: "table", group: disabled ? "commodities" : "perps" }, false, "study")
        }
      />
    </StudyPanel>
  );
}
