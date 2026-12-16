import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";

import { STATUS_LABEL } from "../services/landchange.js";
import { storyFeedQuery } from "../services/queries.js";
import DateField from "./DateField.jsx";
import PlaceThumb from "./PlaceThumb.jsx";
import "./story-reading.css";

const monthFmt = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const dayFmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const asDay = (iso) => new Date(`${iso}T00:00:00Z`);
const PAGE = 20;

/** One story in a list: its thumbnail, name and title, and an auto-detected badge. */
function StoryRow({ s, selected, onSelect, showDate = false }) {
  return (
    <li>
      <button
        type="button"
        className="site-item story-item"
        aria-current={selected === s.slug ? "true" : undefined}
        onClick={() => onSelect(s)}
      >
        <PlaceThumb url={s.thumb_url} date={s.thumb_date} />
        <span className="site-copy">
          <strong>{s.name ?? s.title}</strong>
          {s.name && <span className="muted">{s.title}</span>}
          {(showDate || s.origin === "auto") && (
            <span className="story-item-meta small">
              {showDate && s.date && <time dateTime={s.date}>{dayFmt.format(asDay(s.date))}</time>}
              {s.origin === "auto" && <span className="badge land-badge-auto">{STATUS_LABEL.auto}</span>}
            </span>
          )}
        </span>
        <span className="site-chevron" aria-hidden="true" />
      </button>
    </li>
  );
}

/** Rows grouped by the month of the period they show, newest first. */
function byMonth(rows) {
  const groups = [];
  for (const s of rows) {
    const key = (s.date ?? "").slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.stories.push(s);
    else groups.push({ key, label: key ? monthFmt.format(asDay(`${key}-01`)) : "Undated", stories: [s] });
  }
  return groups;
}

/** Latest: every story newest first, filtered by theme, origin and dates, a page at a time. */
function LatestStories({ themes, selected, onSelect }) {
  const [filters, setFilters] = useState({ theme: "", origin: "", since: "", until: "" });
  const datesBackwards = filters.since && filters.until && filters.since > filters.until;
  const feed = useInfiniteQuery({ ...storyFeedQuery(filters, PAGE), enabled: !datesBackwards });
  const rows = feed.data?.pages.flatMap((p) => p.stories) ?? null;
  const error = feed.error && (feed.error.response?.data?.message || feed.error.message || "Couldn't load the stories.");
  const set = (key, value) => setFilters((f) => ({ ...f, [key]: value }));

  return (
    <section className="story-latest" aria-label="Latest stories">
      <form className="story-filters small" onSubmit={(e) => e.preventDefault()}>
        <label>
          Theme
          <select value={filters.theme} onChange={(e) => set("theme", e.target.value)}>
            <option value="">All</option>
            {themes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <label>
          Found by
          <select value={filters.origin} onChange={(e) => set("origin", e.target.value)}>
            <option value="">Anyone</option>
            <option value="curated">The team (reviewed)</option>
            <option value="auto">NISAR Watch (not reviewed)</option>
          </select>
        </label>
        <DateField label="From" value={filters.since} onChange={(v) => set("since", v)} />
        <DateField label="To" value={filters.until} onChange={(v) => set("until", v)} />
      </form>
      {feed.data?.pages[0].latest_detection && (
        <p className="small muted">NISAR Watch last found a change on {dayFmt.format(asDay(feed.data.pages[0].latest_detection))}.</p>
      )}
      {datesBackwards ? (
        <p className="error" role="alert">&ldquo;From&rdquo; is after &ldquo;To&rdquo;.</p>
      ) : error ? (
        <p className="error" role="alert">
          {error}{" "}
          <button type="button" className="btn btn-link" onClick={() => feed.refetch()}>Try again</button>
        </p>
      ) : !rows ? (
        <p className="muted" role="status">Loading stories…</p>
      ) : !rows.length ? (
        <p className="muted">No stories match.</p>
      ) : (
        <>
          {byMonth(rows).map((g) => (
            <section key={g.key || "undated"} className="story-theme" aria-label={g.label}>
              <h2 className="story-theme-title">{g.label}</h2>
              <ul className="site-items">
                {g.stories.map((s) => <StoryRow key={s.slug} s={s} selected={selected} onSelect={onSelect} showDate />)}
              </ul>
            </section>
          ))}
          <p className="small muted">
            {rows.length} of {feed.data.pages[0].total}
            {feed.hasNextPage && (
              <>
                {" · "}
                <button type="button" className="btn btn-link" onClick={() => feed.fetchNextPage()} disabled={feed.isFetchingNextPage}>Show more</button>
              </>
            )}
          </p>
        </>
      )}
    </section>
  );
}

/**
 * Stories mode, sidebar: the places grouped by theme, or Latest (newest
 * first, with filters). Each row is a place, pictured by one of its own
 * NISAR passes, with what its record shows; the story's question is asked
 * once it is open (StoryPanel). Stories found by NISAR Watch carry a
 * "not reviewed" badge.
 */
export default function StoryList({ data, selected, onSelect, view = "theme", onViewChange }) {
  if (!data) return <p className="panel muted" role="status">Loading stories…</p>;
  if (!data.stories?.length) return <p className="panel muted">No stories could be loaded.</p>;
  const byTheme = (data.themes ?? []).map((t) => ({
    ...t,
    stories: data.stories.filter((s) => s.theme === t.id),
  })).filter((t) => t.stories.length);
  const latest = view === "latest";

  return (
    <section className="story-list" aria-label="Stories">
      {onViewChange && (
        <div className="story-view-switch segmented" role="group" aria-label="Show stories">
          {[["theme", "By theme"], ["latest", "Latest"]].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="btn btn-small btn-link"
              aria-pressed={view === id}
              onClick={() => onViewChange(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {latest && <LatestStories themes={data.themes ?? []} selected={selected} onSelect={onSelect} />}
      {!latest && byTheme.map((theme) => (
        <section key={theme.id} className="story-theme" aria-labelledby={`story-theme-${theme.id}`}>
          <h2 id={`story-theme-${theme.id}`} className="story-theme-title">
            <span className={`story-theme-dot theme-${theme.id}`} aria-hidden="true" />
            {theme.label}
          </h2>
          <ul className="site-items">
            {theme.stories.map((s) => <StoryRow key={s.slug} s={s} selected={selected} onSelect={onSelect} />)}
          </ul>
        </section>
      ))}
      <details className="story-method small">
        <summary>How these stories were chosen</summary>
        <p>
          <strong>Study sites</strong> have radar records that show a clear change. We dropped candidates
          because of noise, wind, flat medians or a lack of stable reference points. This favors places where something changed.
        </p>
        <p>
          <strong>Before &amp; after places</strong> follow a reported event or a seasonal change. We grade
          each by how clearly NISAR shows it. Investigate also lists places where the radar showed no change.
        </p>
        <p>
          NISAR GCOV and GUNW come from NASA/ISRO via ASF DAAC. Rain and river flow are modeled
          (ECMWF IFS, ERA5, GloFAS, via Open-Meteo). <a href="/docs/data/methods">Data &amp; methods</a>
        </p>
        <p>
          <strong>Auto-detected</strong> stories are found by NISAR Watch, a daily job that checks new passes
          for a lasting change and writes only what it measured. No person has reviewed them.
        </p>
      </details>
    </section>
  );
}
