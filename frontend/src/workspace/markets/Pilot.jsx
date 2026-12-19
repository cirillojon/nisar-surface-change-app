import ReportHeadline from "./ReportHeadline.jsx";
import { amount, dateLabel } from "./model.js";
import { signed, pct } from "./deskModel.js";
import { deliveryMonth, perps, hour, status, replayStats } from "./research.js";
import ResearchChart from "./ResearchChart.jsx";

const percent = (v) => (v == null ? "—" : signed(v, 2) + "%");
const at = (t) => (t ? new Date(t).toISOString().replace("T", " ").slice(0, 19) + " UTC" : "—");
const money = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
function Outcomes({ rows, now }) {
  const available = rows?.filter((r) => r.end > now && r.at > now - 360000);
  return (
    <details className="mr-note">
      <summary>Experimental · WTI outcome contracts</summary>
      <p>
        HIP-4 · Yes bids and offers in cents for a threshold on the XYZ perpetual. These prices depend on the
        same oil contract. Wide spreads indicate limited liquidity.
      </p>
      {available?.length ? (
        available.map((r) => (
          <div key={r.id} className="mr-data">
            <b>
              Threshold ${r.threshold} · {at(r.end)}
            </b>
            <span>
              {(r.bid * 100).toFixed(2)}¢ bid / {(r.ask * 100).toFixed(2)}¢ ask
            </span>
            <small>
              {r.venue} #{r.id} · {r.rule} · {r.seconds} sec · observed {at(r.at)}
            </small>
          </div>
        ))
      ) : (
        <small>No recent two-sided WTI outcomes.</small>
      )}
    </details>
  );
}
export function Pilot({ coin, board, history, change, span, view, loadingBoard, loadingHistory }) {
  const r = board?.quotes?.[coin];
  const [, unit] = perps[coin];
  const flag = status(board, coin, board?.received);
  const bars = history?.[coin]?.bars || [];
  const points = bars
    .filter((b) => b[0] >= (bars.at(-1)?.[0] || 0) - (Number(span) - 1) * hour)
    .map(([t, v, , n]) => [t + hour, v, null, n]);
  const first = r?.position?.[0];
  const related = perps[coin][2];
  const headlines = related
    ? view.model.news
        .filter(
          (n) =>
            n.tags.includes(related) &&
            Date.parse(n.at) >= points[0]?.[0] &&
            Date.parse(n.at) <= points.at(-1)?.[0],
        )
        .slice(0, 5)
    : [];
  const events = headlines.map((n) => ({ title: n.title, day: Date.parse(n.at), id: n.key }));
  const sample = Number(view.params.get("inspect"));
  const matched = points.find((row) => row[0] >= sample);
  const quote = view.records.strips?.[related];
  const month = quote?.curve?.find(
    ([m, s]) =>
      m === r?.month && s.startsWith({ BRENTOIL: "BZ", NATGAS: "NG", COPPER: "HG" }[coin.slice(4)] || "---"),
  );

  const spread = r?.bid && r?.ask ? ((r.ask - r.bid) / ((r.ask + r.bid) / 2)) * 10000 : null;
  if (loadingBoard) return <ResearchChart loading volume />;
  if (!r)
    return <p role="status">No active feed for {coin}. Conventional prices remain available under Price.</p>;
  return (
    <>
      <div className="mr-perp">
        <ResearchChart
          key={coin + span}
          rows={points}
          loading={loadingHistory}
          unit={unit}
          series="Completed hour"
          events={events}
          selected={sample ? matched?.[0] : null}
          pick={(inspect) => change({ inspect }, true)}
          volume
          header={
            <div className="mr-price">
              <div>
                <strong>
                  {r.price ? amount(r.price) : "—"} <small>{unit}</small>
                </strong>
                <span title={at(r.tradeAt)} className={flag ? "mr-warn" : "mr-good"}>
                  {flag || "Recent trade"}
                </span>
              </div>
              <div className="mr-tabs">
                {[
                  ["24", "1D"],
                  ["168", "1W"],
                  ["720", "1M"],
                ].map(([v, k]) => (
                  <button
                    key={k}
                    aria-pressed={span === v}
                    onClick={() => change({ span: v, inspect: null }, true)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          }
        />

        <section className="mr-book" aria-label="Contract details">
          <div className="mr-metrics">
            {[
              ["Bid / ask", r.bid && r.ask ? amount(r.bid) + " / " + amount(r.ask) : "—"],
              ["Spread", spread == null ? "—" : spread.toFixed(1) + " bp"],
              [
                "Best size · bid / ask",
                r.bidSize && r.askSize ? amount(r.bidSize) + " / " + amount(r.askSize) : "—",
              ],
              ["Mark", amount(r.mark)],
              ["Oracle", amount(r.oracle)],
              ["24h notional", r.volume == null ? "—" : "$" + money.format(r.volume)],
              ["Open interest · units", r.interest == null ? "—" : money.format(r.interest)],
              [
                "Funding · hourly",
                r.funding == null
                  ? "—"
                  : (r.funding * 100).toLocaleString("en-US", {
                      maximumSignificantDigits: 4,
                      signDisplay: "exceptZero",
                    }) + "%",
              ],
              [
                "OI since " + (first ? at(first[0] * 300000).slice(11, 16) + " UTC" : "start"),
                r.position?.length > 1 ? percent(pct(r.interest, first[1])) : "Collecting",
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <b>{v}</b>
              </div>
            ))}
          </div>
        </section>
      </div>
      {r.month && (
        <div className="mr-reference">
          <span>Reference · {deliveryMonth(r.month)}</span>
          {month ? (
            <>
              <b>
                {month[1]} · {amount(month[2])} {unit}
              </b>
              <small>Yahoo Finance · {quote.day} · separate session</small>
            </>
          ) : (
            <small>No matching futures quote for this delivery month.</small>
          )}
        </div>
      )}
      {headlines.length > 0 && (
        <details className="mr-note">
          <summary>Reporting on this chart · {headlines.length}</summary>
          <p>Amber marks publication or indexing times. Select a report to inspect the next hourly close.</p>
          {headlines.map((n) => (
            <div key={n.key}>
              <button className="mr-news" onClick={() => change({ inspect: Date.parse(n.at) }, true)}>
                <ReportHeadline story={n} showPublisher={false} />
              </button>
              <a href={n.url} target="_blank" rel="noreferrer">
                {n.publisher} ↗
              </a>
            </div>
          ))}
        </details>
      )}
      <details className="mr-note">
        <summary>Pricing & availability</summary>
        <small className="mr-timing">
          <span>Last trade · {at(r.tradeAt)}</span>
          <span>Book · {at(r.bookAt)}</span>
          <span>Context · {at(r.contextAt)}</span>
          <a
            href="https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals"
            target="_blank"
            rel="noreferrer"
          >
            Hyperliquid
          </a>
        </small>
        <p>Hourly closes use completed UTC hours. Bars show trade counts.</p>
        <p>
          The mark is the risk price. The oracle is the reference price and may use internal trades and quotes
          outside underlying sessions. Continuous futures and perpetual histories stay separate. Alerts pause
          when data is stale, thin or rolling.
        </p>
        {r.month && (
          <a
            href="https://docs.trade.xyz/perpetuals/specifications-and-schedules/roll-schedules/"
            target="_blank"
            rel="noreferrer"
          >
            XYZ delivery schedule
          </a>
        )}
        <p>
          {Object.entries(board.available || {})
            .map(([key, v]) => key + " · " + v.length)
            .join(" / ")}{" "}
          listings checked {at(board.verified)}. Only reviewed symbols are selectable.
        </p>
      </details>
      {coin === "xyz:CL" && <Outcomes rows={board.outcomes} now={board.received} />}
    </>
  );
}

export function Weekend({ coin, history, view, change }) {
  const options = Object.keys(perps).filter((k) => history?.[k]?.weeks?.length);
  const key = coin;
  if (!options.length)
    return (
      <p>
        No matched sessions available. Replays require a verified delivery month and trades in both markets.
      </p>
    );
  if (!options.includes(key))
    return (
      <>
        <p>No matched weekend for {key || "this selection"}. Choose a market to replay.</p>
        {options.map((k) => (
          <button key={k} className="mr-item" onClick={() => change({ contract: k, studyMode: "weekend" })}>
            {perps[k][0]} <small>{k}</small>
          </button>
        ))}
      </>
    );
  const weeks = history[key].weeks;
  const requested = view.params.get("weekend");
  const week = requested ? weeks.find((w) => w.fri === requested) : weeks[0];
  if (!week)
    return (
      <>
        <p>No matched session for this date.</p>
        <button className="mr-item" onClick={() => change({ weekend: weeks[0].fri })}>
          Open latest replay · {dateLabel(weeks[0].fri)}
        </button>
      </>
    );
  const { perp, future } = replayStats(week);
  const rows = week.bars.map(([t, v, n]) => [t + hour, pct(v, week.bars[0][1]), null, n]);
  const [name, unit, id] = perps[key];
  const from = week.bars[0][0];
  const monthCode = week.symbol.match(/([FGHJKMNQUVXZ])(\d\d)\./);
  const month = monthCode
    ? deliveryMonth(
        "20" + monthCode[2] + "-" + String("FGHJKMNQUVXZ".indexOf(monthCode[1]) + 1).padStart(2, "0"),
      )
    : week.symbol;
  const missing = Math.max(0, Math.round((week.end - from) / hour) - rows.length);
  const direction = (n) => (n > 0 ? "higher" : n < 0 ? "lower" : "flat");
  const news = view.model.news.filter(
    (n) => n.tags.includes(id) && Date.parse(n.at) >= from + hour && Date.parse(n.at) <= week.end,
  );
  return (
    <>
      <div className="mr-row">
        <small>
          {month} · {week.symbol}
        </small>

        <select
          aria-label="Friday session"
          value={week.fri}
          onChange={(e) => change({ weekend: e.target.value })}
        >
          {weeks.map((w) => (
            <option key={w.fri} value={w.fri}>
              {dateLabel(w.fri)}
            </option>
          ))}
        </select>
      </div>
      <h3 className="mr-takeaway">
        {perp == null
          ? "Last hourly trade unavailable."
          : name + " traded " + direction(perp) + " over the weekend."}{" "}
        {future == null ? "Awaiting the futures reopen." : "Futures reopened " + direction(future) + "."}
      </h3>
      <div className="mr-metrics mr-result">
        <div>
          <small>Perp before reopen</small>
          <b>{perp == null ? "Incomplete" : percent(perp)}</b>
          <small>
            {amount(week.bars[0][1])} → {perp == null ? "—" : amount(week.bars.at(-1)[1])} {unit}
          </small>
        </div>
        <div>
          <small>{week.symbol} · reopen</small>
          <b>{future == null ? "Pending" : percent(future)}</b>
          <small>
            {amount(week.close)} → {amount(week.reopen)} {unit}
          </small>
        </div>
        <div>
          <small>Absolute gap</small>
          <b>{perp != null && future != null ? Math.abs(perp - future).toFixed(2) + " pp" : "Pending"}</b>
          <small>{at(week.end)}</small>
        </div>
      </div>
      <ResearchChart
        key={key + week.fri}
        rows={rows}
        series="Perp · from Friday"
        events={news.map((n) => ({ day: Date.parse(n.at), id: n.key }))}
        unit="Δ"
        volume
        terminal={future}
        terminalTime={week.end}
        terminalLabel={month + " reopen"}
        source={key + " · completed hours · " + missing + " missing · separate Friday baselines."}
      />
      <details className="mr-note">
        <summary>Session rules & sources</summary>
        <p>
          Each move starts from its own Friday 4 pm ET hourly close. The last traded hour before Sunday 6 pm
          is compared with the first futures bar. Missing trades and unverified roll periods are excluded.{" "}
          {key === "xyz:BRENTOIL" && "NYMEX BZ is a Brent comparator."}
        </p>
        <a
          href={"https://finance.yahoo.com/quote/" + week.symbol + "/history/"}
          target="_blank"
          rel="noreferrer"
        >
          Yahoo Finance · {week.symbol}
        </a>
      </details>
      {news.map((n) => (
        <a className="mr-item" href={n.url} target="_blank" rel="noreferrer" key={n.key}>
          {n.title}
          <small>
            {n.publisher} · {at(n.at)}
          </small>
        </a>
      ))}
      <h3>Matched weekends</h3>
      {weeks.map((w) => {
        const a = replayStats(w);
        return (
          <button
            key={w.fri}
            aria-pressed={week.fri === w.fri}
            className="mr-item"
            onClick={() => change({ weekend: w.fri })}
          >
            <span>
              {dateLabel(w.fri)} · {w.symbol}
            </span>
            <span>
              Perp {percent(a.perp)} · Futures {percent(a.future)}
            </span>
          </button>
        );
      })}
    </>
  );
}
