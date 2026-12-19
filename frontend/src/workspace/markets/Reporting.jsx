import "./reporting.css";
import { useState } from "react";
import MarketSelect from "./MarketSelect.jsx";
import StudyPanel from "./StudyPanel.jsx";
import { Row } from "./DeskWidgets.jsx";
import { ArrowLeft, Search } from "lucide-react";
import { markets } from "./model.js";
import { route } from "./research.js";
import ReportHeadline from "./ReportHeadline.jsx";

const sections = {
  Energy: ["oil", "gas", "power"],
  Agriculture: ["food", "soybeans", "wheat", "sugar", "rice", "coffee", "cocoa", "palm", "cotton"],
  Metals: ["copper", "lithium"],
  Shipping: ["shipping"],
  Semiconductors: ["chips"],
};

// Give each story one home, while keeping every source and tag searchable.
function sectionFor(story) {
  for (const tag of story.tags) {
    const section = Object.keys(sections).find((name) => sections[name].includes(tag));
    if (section) return section;
  }
  return "Other";
}

export function ReportingBack({ view, change, compact }) {
  return (
    <button
      className="mr-return"
      aria-label={view.parent?.label === "study" ? "Back to study" : "Back to briefing"}
      onClick={view.parent?.go ?? (() => change({ briefView: null, reports: null, topic: null }))}
    >
      <ArrowLeft size={15} aria-hidden="true" />
      {!compact && (view.parent?.label === "study" ? "Study" : "Briefing")}
    </button>
  );
}

export default function Reporting({ news, reports, view, change, phone }) {
  const [draft, setDraft] = useState(null);
  const query = draft ?? view.params.get("reports") ?? "";
  const topic = view.params.get("topic") || "";
  function headline(story, featured = false) {
    const patch = route(story.key, view);
    if (story.tags.includes(view.id)) patch.commodity = view.id;
    return (
      <button
        key={story.key}
        title="View price window in Research"
        className={featured ? "mr-news mr-feature" : "mr-news"}
        data-return={story.key}
        onClick={() =>
          change(
            { ...patch, desk: "briefing", reports: query, topic },
            false,
            reports ? "reporting" : "briefing",
          )
        }
      >
        <ReportHeadline story={story} grouped section={featured ? sectionFor(story) : null} />
      </button>
    );
  }

  if (!reports)
    return (
      <section className="mr-reporting">
        <div className="mr-row">
          <h3>Reporting</h3>
          <button
            className="mr-text"
            data-return="reports"
            onClick={() => change({ briefView: "reports", reports: null, topic: null }, false, "briefing")}
          >
            All reporting →
          </button>
        </div>
        {news.slice(0, 4).map((story) => headline(story))}
        {!news.length && <p>No matching reports for this selection.</p>}
      </section>
    );

  const topics = [...Object.keys(sections), "Other"].filter((name) =>
    news.some((n) => sectionFor(n) === name),
  );
  const selected = topics.includes(topic) ? topic : "";
  const term = query.trim().toLowerCase();
  const results = news.filter(
    (story) =>
      (!selected || sectionFor(story) === selected) &&
      (!term ||
        story.items.some((item) =>
          [
            item.title,
            item.publisher,
            sectionFor(story),
            ...item.tags,
            ...item.tags.map((k) => markets[k]?.[0]),
          ]
            .join(" ")
            .toLowerCase()
            .includes(term),
        )),
  );
  const publishers = new Map();
  for (const story of results)
    for (const publisher of new Set(story.items.map((i) => i.publisher).filter(Boolean)))
      publishers.set(publisher, (publishers.get(publisher) || 0) + 1);
  const [lead, ...rest] = results;
  const latest = rest.slice(0, 4);
  const remaining = rest.slice(latest.length);
  const select = (topic) => change({ topic }, true);

  return (
    <section className="mr-reporting mr-edition">
      <StudyPanel title="Reporting coverage">
        <div className="fs-stats">
          <span>
            <strong>{results.length}</strong>Stories
          </span>
          <span>
            <strong>{publishers.size}</strong>Publishers
          </span>
        </div>
        {!!publishers.size && (
          <>
            <h3>Publishers</h3>
            {[...publishers]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 6)
              .map(([publisher, count]) => (
                <Row
                  key={publisher}
                  title={publisher}
                  value={count}
                  active={query === publisher}
                  onClick={() => change({ reports: query === publisher ? null : publisher }, true)}
                />
              ))}
          </>
        )}
        {query && (
          <button className="mk-back" onClick={() => change({ reports: null }, true)}>
            Clear search
          </button>
        )}
        <small>Similar headlines are grouped. Publisher counts can overlap.</small>
      </StudyPanel>
      <div className="mr-edit-tools">
        {!phone && <ReportingBack view={view} change={change} />}
        {topics.length > 1 && (
          <>
            <div className="mr-topics" role="group" aria-label="Reporting topics">
              {["", ...topics].map((name) => (
                <button key={name} aria-pressed={selected === name} onClick={() => select(name)}>
                  {name || "All topics"}
                </button>
              ))}
            </div>
            <div className="mr-topic-picker">
              <MarketSelect
                caption={selected || "All topics"}
                aria-label="Reporting topic"
                value={selected}
                onChange={(e) => select(e.target.value)}
              >
                {["", ...topics].map((name) => (
                  <option key={name} value={name}>
                    {name || "All topics"}
                  </option>
                ))}
              </MarketSelect>
            </div>
          </>
        )}
        <label className="mr-report-search">
          <Search size={15} aria-hidden="true" />
          <input
            aria-label="Filter reporting"
            type="search"
            placeholder={phone ? "Search reports" : "Headline, publisher or topic"}
            autoCapitalize="none"
            autoCorrect="off"
            enterKeyHint="search"
            maxLength={96}
            value={query}
            onBlur={() => setDraft(null)}
            onChange={(e) => {
              setDraft(e.target.value);
              change({ reports: e.target.value }, true);
            }}
          />
        </label>
      </div>
      {!lead ? (
        <p role="status">No matching reports for this selection.</p>
      ) : term ? (
        <div className="mr-results">{results.map((story) => headline(story))}</div>
      ) : (
        <>
          <div className="mr-front">
            {headline(lead, true)}
            {latest.length > 0 && (
              <section>
                <h3>Latest</h3>
                {latest.map((story) => headline(story))}
              </section>
            )}
          </div>
          <div className="mr-sections-grid">
            {topics.map((name) => {
              const list = remaining.filter((story) => sectionFor(story) === name);
              if (!list.length) return null;
              return (
                <section key={name}>
                  <div className="mr-section-name">
                    <h3>{selected ? "More in " + name : name}</h3>
                    {!selected && list.length > 4 && (
                      <button
                        className="mr-text"
                        data-return={"topic-" + name}
                        aria-label={"View all " + name + " reporting"}
                        onClick={() => change({ topic: name })}
                      >
                        View all →
                      </button>
                    )}
                  </div>
                  {(selected ? list : list.slice(0, 4)).map((story) => headline(story))}
                </section>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
