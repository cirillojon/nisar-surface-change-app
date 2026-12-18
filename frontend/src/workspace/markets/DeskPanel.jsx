import { useRef, useLayoutEffect } from "react";
import { ArrowLeft, ArrowRight, MapPin } from "lucide-react";
import { areas, markets, priceOn } from "./model.js";
import { lensPatch, marketSearch, study } from "./intelligence.js";
import {
  assets,
  fmt,
  history,
  instruments,
  macro,
  relatedId,
  rootTitles,
  sources,
  themes,
  titleOf,
} from "./deskModel.js";
import { Change, Day, Line, Links, Missing, Reference, Row, Search, Stat } from "./DeskWidgets.jsx";
import { DeskContext, useDesk } from "./useDesk.js";
import DeskSupply from "./DeskSupply.jsx";
import DeskFinance, { TickerRows } from "./DeskFinance.jsx";

function StoryRow({ story: r }) {
  const { go } = useDesk();
  return (
    <Row
      title={r.title}
      note={
        <>
          {r.publisher} · <Day day={r.at} />
          {r.items.length > 1 ? " · " + r.items.length + " sources" : ""}
        </>
      }
      onClick={() => go(r.key)}
    />
  );
}
function Story({ story: r }) {
  const { view, points, go, moveDate, change } = useDesk();
  const publishers = new Set(r.items.map((i) => i.publisher)).size;
  const linked = r.tags.filter((k) => Object.hasOwn(markets, k));
  const local = linked.includes(view.id);
  const move = local && study(points, r.at.slice(0, 10), 1);
  return (
    <>
      {view.space === "research" && <h2>Reporting sources</h2>}
      <small>
        {r.code ? areas[r.code].name + " · " : ""}
        {r.items.length} {r.items.length > 1 ? "articles" : "article"} · {publishers}{" "}
        {publishers > 1 ? "publishers" : "publisher"}
      </small>
      {view.space === "map" && <h2>{r.title}</h2>}
      {r.items.map((article) => (
        <div className="md-article" key={article.url}>
          <Reference url={article.url}>{article.publisher}</Reference>
          <small>
            {article.via === "GDELT" ? "Indexed" : "Published"} {article.at.slice(0, 16).replace("T", " ")}{" "}
            UTC · {article.via}
          </small>
        </div>
      ))}
      {r.code && (
        <Row
          title={"Show " + areas[r.code].name + " on map"}
          note="Named in the headline"
          onClick={() => change({ ...lensPatch(null, r.code), space: null })}
        />
      )}
      {publishers > 1 && (
        <small>Multiple publishers covered similar headlines. They may share a source.</small>
      )}
      {move && view.space === "map" && (
        <>
          <Row
            title={markets[view.id][0] + " · next session"}
            note={<Day day={move.after[0]} />}
            onClick={() => moveDate(move.after[0])}
            value={<Change value={move.move} />}
          />
          <small>
            From the last session on or before the article date. Timing alone cannot explain the move.
          </small>
        </>
      )}
      <h3>Linked markets</h3>
      {linked.map((id) => (
        <Row key={id} title={markets[id][0] + " benchmark"} onClick={() => go("curves", id)} />
      ))}
      <Links keys={Object.keys(themes).filter((k) => themes[k][2].some((tag) => r.tags.includes(tag)))} />
      {view.space === "map" && <Row title="All news" onClick={() => go("wire")} />}
    </>
  );
}
function News() {
  const { view, change } = useDesk();
  const tags = {
    ...Object.fromEntries(Object.entries(markets).map(([id, v]) => [id, v[0]])),
    power: "Power",
    chips: "Semiconductors",
    food: "Food prices",
    shipping: "Shipping",
  };
  const rows = view.model.news.filter(
    (r) =>
      (!view.sub || r.tags.includes(view.sub)) &&
      [r.title, r.publisher, areas[r.code]?.name].join(" ").toLowerCase().includes(view.q.toLowerCase()),
  );
  return (
    <>
      <h2>News</h2>
      <Search placeholder="Headline, publisher or country" />
      <select
        value={view.sub}
        aria-label="News topic"
        onChange={(e) => change({ sub: e.target.value }, true)}
      >
        <option value="">All topics</option>
        {Object.entries(tags).map(([key, v]) => (
          <option key={key} value={key}>
            {v}
          </option>
        ))}
      </select>
      <small>Recent reporting · similar headlines grouped. Open a story for source links and timing.</small>
      {rows.length ? (
        rows.map((r) => <StoryRow key={r.key} story={r} />)
      ) : (
        <p>No matching coverage in this sample.</p>
      )}
    </>
  );
}
function Policy() {
  const { view, change, locate } = useDesk();
  const rows = (view.records.policy || []).filter((r) => !view.sub || r.tags.includes(view.sub));
  return (
    <>
      <h2>Trade policy</h2>
      <small>Selected WTO notifications. Check the original record for scope and current status.</small>
      <select
        aria-label="Policy market"
        value={view.sub}
        onChange={(e) => change({ sub: e.target.value }, true)}
      >
        <option value="">All markets</option>
        {Object.entries(markets)
          .filter(([id]) => view.records.policy?.some((r) => r.tags.includes(id)))
          .map(([id, v]) => (
            <option key={id} value={id}>
              {v[0]}
            </option>
          ))}
      </select>
      {rows.map((r) => {
        const code = Object.keys(areas).find((c) => areas[c].name === r.country.split(",")[0]);
        return (
          <div className="md-article" key={r.id}>
            <strong>{r.country}</strong>
            <p>{r.description}</p>
            <small>
              From <Day day={r.start} />
              {r.end && (
                <>
                  {" "}
                  · listed end <Day day={r.end} />
                </>
              )}
            </small>
            <Reference url={"https://qr.wto.org/en/qrs/" + r.id}>WTO #{r.id}</Reference>
            {code && (
              <button
                className="mk-back"
                onClick={() => locate(code, r.tags.find((k) => Object.hasOwn(markets, k)) || view.id)}
              >
                View country
              </button>
            )}
          </div>
        );
      })}
      {!rows.length && <Missing />}
    </>
  );
}

function Briefing() {
  const { view, go, onHighlight } = useDesk();
  const { model } = view;
  return (
    <>
      <div className="md-heading">
        <h2>Top stories</h2>
        <small>
          <Day day={model.today} /> UTC
        </small>
      </div>
      {model.brief.length ? (
        model.brief.map((r, i) => (
          <button
            key={r.key}
            className={i === 0 ? "md-feature" : "md-lead"}
            onClick={() => go(r.key)}
            onPointerEnter={() => onHighlight(r.key)}
            onPointerLeave={() => onHighlight(null)}
            onFocus={() => onHighlight(r.key)}
            onBlur={() => onHighlight(null)}
          >
            <div className="md-meta">
              <span>
                {String(i + 1).padStart(2, "0")} · {r.group}
              </span>
              <Day day={r.day} />
            </div>
            <strong>{r.name}</strong>
            <div className="md-reading">
              <span>
                {r.label}
                <small>
                  <Change value={r.change} /> vs prior {r.period || "week"}
                </small>
              </span>
              <Line mini series={r.series.slice(-18)} />
            </div>
            {i === 0 && Number.isFinite(r.season?.difference) && (
              <small>
                {fmt(Math.abs(r.season.difference))}% {r.season.difference < 0 ? "below" : "above"} the
                seasonal median
              </small>
            )}
          </button>
        ))
      ) : (
        <p>No recent observations to rank.</p>
      )}
      <details className="mk-block">
        <summary>How these are ranked</summary>
        <p>
          Recent changes are weighted by rarity (32%), size (27%), seasonal difference (21%), freshness
          (15%) and linked evidence (5%). Changes from a low base are discounted. One per category, up to
          two per commodity. Dates mark observations. This ranking measures unusual activity, without
          forecasting price direction.
        </p>
      </details>
      <Links keys={["wire", "rules"]} />
      {model.news.slice(0, 4).map((r) => (
        <StoryRow key={r.key} story={r} />
      ))}
    </>
  );
}

function Theme({ item }) {
  const { view, go, lens } = useDesk();
  const [name, id, tags, tickers, keys] = item;
  const stories = view.model.news.filter((r) => r.tags.some((k) => tags.includes(k))).slice(0, 4);
  return (
    <>
      <small>Theme · {markets[id][0]} benchmark</small>
      {view.space === "map" && <h2>{name}</h2>}
      <h3>Connected markets</h3>
      <Links keys={keys} />
      {view.focus === "shipping" && <Row title="Chokepoint traffic" onClick={() => lens("maritime")} />}
      {view.focus === "food" && <Row title="Local food prices" onClick={() => lens("retail")} />}
      {view.focus === "minerals" && <Row title="Lithium trade" onClick={() => lens("trade")} />}
      {view.space === "map" && (
        <>
          <h3>Companies & funds</h3>
          <TickerRows keys={tickers} />
        </>
      )}
      <small>Editorial selection · USD. Membership does not establish a supplier relationship.</small>
      {stories.length > 0 && (
        <>
          <h3>Related reporting</h3>
          {stories.map((r) => (
            <StoryRow key={r.key} story={r} />
          ))}
        </>
      )}
      <Row title="All news" onClick={() => go("wire", id, { sub: tags[0] })} />
    </>
  );
}
function Explore() {
  const { view, go, open, locate, lens } = useDesk();
  const { model, q, id } = view;
  const query = q.trim().toLowerCase();
  const lookup = query && marketSearch(query, id);
  const results =
    query &&
    [
      ...new Set([
        ...Object.keys(themes),
        ...Object.keys(assets),
        ...Object.keys(history),
        ...Object.keys(instruments),
        ...Object.keys(macro),
        ...Object.keys(rootTitles),
        ...Object.keys(model.catalog),
        ...Object.keys(model.plants),
      ]),
    ].filter((k) => {
      const r = model.plants[k] || model.catalog[k] || assets[k];
      const text = [
        k,
        titleOf(k, model),
        areas[r?.code]?.name,
        r?.area,
        r?.operator,
        r?.state,
        r?.group,
        r?.label,
        r?.id,
        ...(themes[k]?.[3] || []),
        ...Object.keys(assets[k]?.companies || {}),
      ]
        .join(" ")
        .toLowerCase();
      return query.split(/\s+/).every((w) => text.includes(w));
    });
  const stories = query && model.news.filter((r) => r.title.toLowerCase().includes(query)).slice(0, 4);
  return (
    <>
      <Search placeholder="Company, facility, place or topic" />
      {query ? (
        <>
          <Links keys={results.slice(0, 35)} />
          {lookup.combinations.map(([k, c]) => (
            <Row key={k + c} title={markets[k][0] + " in " + areas[c].name} onClick={() => locate(c, k)} />
          ))}
          {lookup.products.map((k) => (
            <Row key={k} title={markets[k][0] + " futures"} onClick={() => go("curves", k)} />
          ))}
          {lookup.matches.slice(0, 8).map((c) => (
            <Row key={c} title={areas[c].name} note={markets[id][0]} onClick={() => locate(c, id)} />
          ))}
          {lookup.related.map((e) => (
            <Row key={e.id} title={e.title} note={e.place} onClick={() => open(e)} />
          ))}
          {stories.map((r) => (
            <StoryRow key={r.key} story={r} />
          ))}
          {!results.length &&
            !lookup.products.length &&
            !lookup.combinations.length &&
            !lookup.matches.length &&
            !lookup.related.length &&
            !stories.length && <p>No matches. Try BHP, soybeans or a power grid.</p>}
        </>
      ) : (
        <>
          <button className="md-feature md-promo" onClick={() => go("journey")}>
            <small>Soybeans · 7 stops</small>
            <strong>
              Field to port <ArrowRight size={18} />
            </strong>
            <span>Harvest, freight and overseas demand</span>
          </button>
          <h3>Themes</h3>
          <Links keys={Object.keys(themes)} />
          <h3>Facilities</h3>
          <Links keys={[...Object.keys(assets), "powerMap", "refineries"]} />
          <h3>Physical markets</h3>
          <Links keys={["chain", "rules"]} />
          <Row title={markets[id][0] + " trade links"} onClick={() => lens("trade")} />
          <h3>Past disruptions</h3>
          <Links keys={Object.keys(history)} />
          <Row title="All satellite events" onClick={() => lens("events")} />
        </>
      )}
    </>
  );
}

function Updated() {
  const { view } = useDesk();
  return (
    <details className="mk-block">
      <summary>Research sources</summary>
      <small>Last successful retrieval in UTC. The dates on individual readings can be earlier.</small>
      {Object.entries(view.sources)
        .filter(([key, s]) => sources[key] && s.through)
        .map(([key, s]) => (
          <Stat
            key={key}
            label={<Reference source={key} />}
            note={
              s.failed
                ? "Update failed · saved reading"
                : "Every " + (s.hours >= 24 ? s.hours / 24 + "d" : s.hours + "h")
            }
          >
            {s.success?.slice(5, 16).replace("T", " ") || "Unavailable"}
          </Stat>
        ))}
    </details>
  );
}
function Page() {
  const { view } = useDesk();
  const { focus, desk, model } = view;
  if (!focus) {
    if (desk === "briefing") return <Briefing />;
    if (desk === "markets") return <DeskFinance />;
    return <Explore />;
  }
  if (focus === "wire") return <News />;
  if (focus === "rules") return <Policy />;
  if (focus.startsWith("news-")) {
    const story = model.news.find((r) => r.key === focus);
    return story ? (
      <Story story={story} />
    ) : (
      <>
        <p>This story has rolled out of the current sample.</p>
        <Links keys={["wire"]} />
      </>
    );
  }
  if (Object.hasOwn(themes, focus)) return <Theme item={themes[focus]} />;
  if (
    Object.hasOwn(instruments, focus) ||
    Object.hasOwn(macro, focus) ||
    ["companies", "etfs", "economy", "curves", "stake"].includes(focus)
  )
    return <DeskFinance />;
  if (titleOf(focus, model)) return <DeskSupply />;
  return <Missing />;
}

export default function DeskPanel({
  view,
  points,
  change,
  open,
  locate,
  explore,
  onHighlight,
  watch,
  compact,
  choose,
  actions,
}) {
  const { id, desk, focus, model } = view;
  const scroll = useRef(null);
  const positions = useRef(new Map());
  const path = [desk, focus, id, view.point].join("/");
  useLayoutEffect(() => {
    if (view.deskPending) return;
    const node = scroll.current;
    const previous = positions.current.get(path);
    if (previous) {
      node.scrollTop = previous.y;
      const target = Array.from(node.querySelectorAll("button")).find(
        (el) => el.textContent === previous.text,
      );
      target?.focus({ preventScroll: true });
    } else if (view.space === "map" && focus && document.activeElement === document.body) {
      node.focus({ preventScroll: true });
    }
  }, [path, focus, view.deskPending, view.space]);
  const go = (key, commodity, patch = {}) => {
    const day = history[key]?.day;
    const from =
      (desk === "briefing" || view.space === "research") && focus && key !== focus
        ? focus.startsWith("news-")
          ? "story"
          : focus === "wire"
            ? "news"
            : Object.hasOwn(themes, focus)
              ? "theme"
              : Object.hasOwn(assets, focus)
                ? "facility"
                : "study"
        : null;
    if (key === "wire" && view.space === "research")
      return change(
        {
          ...lensPatch(null),
          space: "briefing",
          briefView: "reports",
          brief: "market",
          commodity: commodity || id,
        },
        false,
        "study",
      );
    change(
      {
        ...lensPatch(null),
        desk,
        focus: key,
        ...(view.space === "research" && { range: null }),
        commodity: commodity || relatedId(key, model, view.home ? null : id),
        ...(day ? { date: day, range: "All" } : {}),
        ...patch,
      },
      false,
      from,
    );
  };
  const lens = (key, point, traffic) =>
    explore({ ...lensPatch(key, null, point), traffic, ...(key === "events" ? { scope: "all" } : {}) });
  const moveDate = (day) => {
    const date = priceOn(points, day)?.[0] || day;
    if (view.space === "research" && model.catalog[focus] && view.params.get("studyMode") !== "price")
      change({ studyMode: "price", date, range: "All" }, false, "activity");
    else change({ date, range: "All" }, true);
  };
  const api = { view, points, change, open, locate, explore, onHighlight, watch, go, lens, moveDate };
  const failures = Object.entries(view.sources).filter(
    ([key, s]) =>
      sources[key] &&
      s.failed &&
      s.through &&
      (key !== "headlines" || desk === "briefing" || focus === "wire" || focus?.startsWith("news-")),
  );
  return (
    <DeskContext.Provider value={api}>
      <div
        className="sidebar-scroll mk-content md-content"
        key={path}
        ref={scroll}
        tabIndex={-1}
        aria-label={view.panelTitle}
        onClickCapture={(e) =>
          positions.current.set(path, {
            y: e.currentTarget.scrollTop,
            text: e.target.closest("button")?.textContent,
          })
        }
        aria-busy={view.deskPending}
      >
        {focus && view.space === "map" && (
          <div className="md-subhead">
            <button className="mk-back" onClick={view.parent?.go ?? (() => choose(desk))}>
              <ArrowLeft size={15} />
              {view.parent
                ? "Back to " + view.parent.label
                : "All " +
                  (desk === "markets"
                    ? "markets"
                    : desk === "briefing"
                      ? "stories"
                      : desk === "following"
                        ? "follows"
                        : "topics")}
            </button>
            {actions}
            {compact && view.nodes.length > 0 && (
              <button className="mk-back" onClick={() => explore({})}>
                <MapPin size={14} />
                Map
              </button>
            )}
          </div>
        )}
        {view.deskPending ? (
          <p role="status">Loading public records…</p>
        ) : (
          <>
            {view.deskError && <p role="status">Research feed unavailable. Some readings are missing.</p>}
            {failures.length > 0 && (
              <small role="status">
                Saved readings · {failures.map(([k]) => sources[k][0]).join(", ")}
              </small>
            )}
            {view.space === "research" &&
              view.nodes.length > 0 &&
              !focus?.startsWith("news-") &&
              !model.catalog[focus] && (
                <Row title="Show on map" note={view.panelTitle} onClick={() => explore({})} />
              )}
            <Page />
            <Updated />
          </>
        )}
      </div>
    </DeskContext.Provider>
  );
}
