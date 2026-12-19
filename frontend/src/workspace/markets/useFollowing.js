import { catalog, isAdditional, observations } from "./coverage.js";
import { useEffect, useState } from "react";
import { areas, markets } from "./model.js";
import { themes, instruments, assets, macro, pct, titleOf } from "./deskModel.js";
const storage = "nisar.markets.following.v1";
function read() {
  try {
    const data = JSON.parse(localStorage.getItem(storage) || "[]");
    if (Array.isArray(data))
      return data.filter(
        (r) =>
          r &&
          Object.hasOwn(markets, r.id) &&
          (!r.code || Object.hasOwn(areas, r.code)) &&
          typeof r.key === "string" &&
          typeof r.name === "string" &&
          (!r.focus || (/^[\w-]{1,70}$/.test(r.focus) && !Object.hasOwn(Object.prototype, r.focus))),
      );
  } catch {
    /* Private browsing or invalid data. */
  }
  return [];
}

export function useFollowing() {
  const [items, set] = useState(read);
  const [error, setError] = useState(false);
  useEffect(() => {
    function sync(e) {
      if (e.key === storage || e.key === null) set(read());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function update(next) {
    set(next);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setError(false);
    } catch {
      setError(true);
    }
  }
  return { items, update, error };
}
export function currentItem(view) {
  const { id, code, model } = view;
  const port = view.lens === "ports" && view.node;
  const focus = view.origin?.key || (port ? port.key : view.focus);
  if (isAdditional(focus))
    return { id, focus, key: "s:" + focus, name: catalog[focus].name, desk: "markets" };
  if (port) return { id, focus, key: "s:" + focus, name: port.name + " exports", desk: "markets" };
  if (
    focus &&
    (Object.hasOwn(themes, focus) ||
      Object.hasOwn(instruments, focus) ||
      Object.hasOwn(macro, focus) ||
      Object.hasOwn(assets, focus) ||
      model.catalog[focus] ||
      model.plants[focus] ||
      ["journey", "stake", "powerMap", "refineries"].includes(focus))
  )
    return { id, focus, key: "s:" + focus, name: titleOf(focus, model), desk: view.desk };
  return {
    id,
    code,
    key: "m:" + id + ":" + (code || ""),
    name: (code ? areas[code].name + " · " : "") + markets[id][0],
  };
}

// Follow a reader's evidence, never their browsing activity. Only the latest
// published values are compared to the last explicitly acknowledged snapshot.
export function snapshot(item, model, d) {
  const { focus, id, code } = item;
  const theme = themes[focus];
  const tags = theme?.[2] || [id];
  const security = isAdditional(focus)
    ? observations(focus, d)
    : d.securities?.[focus] || d.macro?.[focus] || d.volatility?.[focus];
  const signal = model.catalog[focus];
  const benchmark = !focus && !code ? d.quotes?.[id] : null;
  const facts = {};
  const series = security || signal?.series;
  if (benchmark?.price != null) facts.reading = benchmark.day + " · " + benchmark.price;
  if (series) facts.reading = series.at(-1).slice(0, 2).join(" · ");
  if (d.filings?.[focus]) facts.filing = d.filings[focus].reports[0].accession;
  if (focus === "stake") facts.holdings = d.holdings?.at(-1)?.filed;
  if (model.plants[focus] || focus === "powerMap") facts.plants = d.generation?.month;
  if (d.fundamentals?.[focus]?.filings?.length) facts.filing = d.fundamentals[focus].filings[0][2];
  if (!series && !isAdditional(focus)) {
    const signals = Object.values(model.catalog).filter((r) =>
      theme
        ? theme[4].includes(r.key)
        : focus === "refineries"
          ? r.group === "Refining"
          : tags.includes(r.id) && (!code || [r.destination, r.code].includes(code)),
    );
    for (const s of signals) facts[s.key] = s.day + " · " + s.label;
    if (theme) {
      for (const k of theme[4]) if (d.macro?.[k]) facts[k] = d.macro[k].at(-1).join(" · ");
      for (const k of theme[3]) {
        const report = d.filings?.[k]?.reports?.[0];
        if (report) facts[k] = report.form + " · " + report.date + " · " + report.accession;
      }
    }
    const story = model.news.find((r) => r.tags.some((k) => tags.includes(k)) && (!code || r.code === code));
    if (story) facts.story = story.at + " · " + story.title;
    if (!benchmark && !code && d.quotes?.[id]?.day) facts.benchmark = d.quotes[id].day;
    if (code) {
      for (const p of d.ports || [])
        if (p.code === code && p.goods.includes(id) && !facts[p.key]) facts[p.key] = p.end;
      const share = (d.crops?.[id] || d.minerals?.[id] || d.energy?.[id])?.values?.[code];
      if (share) facts.production = String(share);
    }
  }
  return {
    facts,
    value: series?.at(-1)?.[1] ?? benchmark?.price ?? null,
    day: series?.at(-1)?.[0] || benchmark?.day || null,
  };
}
export function alertFor(item, latest) {
  const updates = Object.keys(latest.facts).filter((k) => {
    const current = latest.facts[k],
      seen = item.seen?.facts?.[k];
    if (item.initial || !current || current === seen) return false;
    return k !== "story" || !seen || current > seen;
  });
  const move = pct(latest.value, item.seen?.value);
  if (item.threshold && updates.includes("reading") && (move == null || Math.abs(move) < item.threshold))
    updates.splice(updates.indexOf("reading"), 1);
  return { updates, move };
}

export function useFollowingState(following, view) {
  // A first follow on World starts the lazy research request. Establish the
  // baseline once it arrives so nothing already on file is marked as new.
  useEffect(() => {
    if (
      view.deskPending ||
      (view.coveragePending && following.items.some((x) => isAdditional(x.focus))) ||
      view.pending ||
      view.deskError ||
      view.feedError ||
      !following.items.some((x) => x.initial)
    )
      return;
    following.update(
      following.items.map((item) =>
        item.initial ? { ...item, initial: false, seen: snapshot(item, view.model, view.records) } : item,
      ),
    );
  }, [following, view]);
  const current = currentItem(view);
  const rows = following.items.map((item) => {
    const latest = snapshot(item, view.model, view.records);
    const changes = alertFor(item, latest);
    return {
      item,
      latest,
      ...changes,
      unread: !view.deskPending && !view.pending && !view.deskError && changes.updates.length > 0,
    };
  });
  const saved = following.items.some((x) => x.key === current.key);
  function remove(key) {
    following.update(following.items.filter((item) => item.key !== key));
  }
  function toggle(item = current) {
    if (following.items.some((r) => r.key === item.key)) {
      remove(item.key);
      return;
    }
    following.update([
      {
        ...item,
        initial: view.deskPending || view.pending || (isAdditional(item.focus) && view.coveragePending),
        seen: snapshot(item, view.model, view.records),
      },
      ...following.items,
    ]);
  }
  function edit(key, values) {
    following.update(following.items.map((item) => (item.key === key ? { ...item, ...values } : item)));
  }
  function mark() {
    following.update(rows.map(({ item, latest, unread }) => (unread ? { ...item, seen: latest } : item)));
  }
  return {
    rows,
    saved,
    toggle,
    current,
    edit,
    mark,
    remove,
    error: following.error,
    unread: rows.filter((r) => r.unread).length,
  };
}
