import { useEffect, useMemo, useState } from "react";
import { useNavigate, useNavigationType } from "react-router-dom";

import { investigationPath, mapHash, readInvestigation } from "../investigation.js";

const KEY = "nisar.map-history.v1";
const LIMIT = 30;
const world = { hash: "", view: null };

function load() {
  try {
    const { entries, cursor } = JSON.parse(window.sessionStorage.getItem(KEY));
    if (Array.isArray(entries) && entries.length <= LIMIT && Number.isInteger(cursor) && entries[cursor] !== undefined) {
      const restored = entries.map((hash) => {
        if (!hash) return world;
        const decoded = readInvestigation(hash);
        if (!decoded?.snapshot || decoded.shared) throw new Error("Invalid history entry");
        return { hash, view: decoded.snapshot.view };
      });
      return { entries: restored, cursor };
    }
  } catch {
    // Private browsing and damaged data should never block the workspace.
  }
  return { entries: [], cursor: -1 };
}

// Coalesce repeated scrubbing/playback and opacity drags, keeping the step
// before the gesture. Different places, layers and tools remain separate.
function changeKind(previous, next) {
  if (!previous || !next) return "selection";
  const controls = new Set();
  for (const field of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (field === "mode" || JSON.stringify(previous[field]) === JSON.stringify(next[field])) continue;
    if (field === "date" || field === "to") controls.add("slider");
    else if (field === "opacity" || field === "camera") controls.add(field);
    else if (field === "catalog" && previous.catalog && next.catalog
      && JSON.stringify({ ...previous.catalog, date: null }) === JSON.stringify({ ...next.catalog, date: null })) controls.add("slider");
    else return "selection";
  }
  return controls.size > 1 ? "selection" : controls.values().next().value;
}

export function recordMap(state, entry, pop, now) {
  const { entries, cursor } = state;
  const current = entries[cursor];
  if (current?.hash === entry.hash) return state;
  if (pop) {
    const found = entries.findLastIndex((e) => e.hash === entry.hash);
    if (found >= 0) return { entries, cursor: found };
  }
  const kind = changeKind(current?.view, entry.view);
  if (!kind) return state;
  const combine = kind !== "selection" && kind === state.kind && cursor === entries.length - 1 && now - state.lastMove < 800;
  const next = [...entries.slice(0, cursor + (combine ? 0 : 1)), entry].slice(-LIMIT);
  return { entries: next, cursor: next.length - 1, lastMove: now, kind };
}

/** A tab's map history contains map settings only. No notebook or shared notes. */
export function useInvestigationHistory({ mapState, ready, empty }) {
  const navigate = useNavigate();
  const type = useNavigationType();
  const [state, setState] = useState(load);
  // A panel/tab change alone isn't a new investigation.
  const hash = mapState ? mapHash({ ...mapState, mode: mapState.mode === "mine" ? "investigate" : mapState.mode }) : "";
  const entry = useMemo(() => hash ? { hash, view: readInvestigation(hash).snapshot.view } : world, [hash]);
  useEffect(() => {
    if (!ready || (!hash && !empty)) return;
    const now = Date.now();
    setState((prev) => recordMap(prev, entry, type === "POP", now));
  }, [entry, hash, ready, type, empty]);
  useEffect(() => {
    try {
      const entries = state.entries.map((e) => e.hash);
      window.sessionStorage.setItem(KEY, JSON.stringify({ entries, cursor: state.cursor }));
    } catch {
      // The in-memory stack still works.
    }
  }, [state]);

  const go = (index) => {
    const item = state.entries[index];
    if (!item || index === state.cursor) return;
    setState({ entries: state.entries, cursor: index });
    navigate(item.view ? investigationPath(item.view, item.hash) : "/workspace");
  };
  const clear = () => setState({ entries: [entry], cursor: 0 });
  return { ...state, go, clear };
}
