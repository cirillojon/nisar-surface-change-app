import { useEffect, useMemo, useRef, useState } from "react";
import { searchGranules } from "../../services/api.js";
import { validInvestigationView } from "../investigation.js";

const KEY = "nisar.watches.v1";
const UNREADABLE = "Watches could not be read. Existing records were left alone.";
const today = () => new Date().toISOString().slice(0, 10);
const productOf = (v) => v.catalog?.product ?? v.product ?? "GCOV";
const identity = (v) => JSON.stringify([v.site, v.place, v.bbox, productOf(v)]);
const day = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)
  && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;
const supported = (v) => validInvestigationView(v) && !v.line && !(v.site && v.catalog);
const REFRESH_ERROR = "Refresh failed. The previous record may be out of date.";
const refreshPublished = async (client) => client.invalidateQueries({
  predicate: (q) => ["site", "site-chain", "sites", "landchange"].includes(q.queryKey[0]),
}, { throwOnError: true });

function read() {
  try {
    const items = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(items) && items.every((w) => supported(w?.view)
      && typeof w.name === "string" && w.id === identity(w.view) && day(w.since))
      && new Set(items.map((w) => w.id)).size === items.length) {
      // Never restore stale "latest" or checking state from storage.
      return items.map(({ id, view, name, since }) => ({ id, view, name, since }));
    }
  } catch { /* Do not overwrite unreadable watches. */ }
  return null;
}

export function latestView(item) {
  const { latest, view, since } = item;
  if (!latest || latest <= since) return view;
  if (view.bbox) return { ...view, catalog: {
    ...view.catalog, product: productOf(view), mode: "time", layer: view.catalog?.layer ?? "color",
    date: latest, start: latest, end: latest, granuleId: undefined,
  } };
  return { ...view, catalog: undefined, date: view.site ? latest : undefined, from: since, to: latest };
}

export function watchCandidate(ws) {
  const view = ws.draft?.view;
  if (!supported(view)) return null;
  const since = view.catalog?.date ?? view.date ?? view.to ?? ws.catalog?.observation?.dates?.at(-1) ?? today();
  if (!day(since)) return null;
  const name = view.name ?? ws.draft.title;
  return { view, name, since, id: identity(view), product: productOf(view) };
}

export function useWatches(ws, online) {
  const [saved, setSaved] = useState(read);
  const [problem, setProblem] = useState(saved ? "" : UNREADABLE);
  const [refreshError, setRefreshError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [live, setLive] = useState({});
  const [checking, setChecking] = useState(false);
  const active = ws.active && online;
  const wasActive = useRef(active);
  const hasPublished = saved?.some((w) => !w.view.bbox);
  const client = ws.data.queryClient;
  function readAgain() {
    const current = read();
    if (current) setSaved(current);
    setProblem(current ? "" : UNREADABLE);
  }
  useEffect(() => {
    const reload = (event) => { if (event.key === KEY || !event.key) readAgain(); };
    window.addEventListener("storage", reload);
    return () => window.removeEventListener("storage", reload);
  }, []);
  // Workspace queries otherwise stay fresh for the lifetime of this tab.
  // Revisit the published record on returning to the page or reconnecting.
  useEffect(() => {
    const returning = active && !wasActive.current;
    wasActive.current = active;
    if (!returning || !hasPublished) return;
    let cancelled = false;
    refreshPublished(client).then(
      () => { if (!cancelled) setRefreshError(""); },
      () => { if (!cancelled) setRefreshError(REFRESH_ERROR); },
    );
    return () => { cancelled = true; };
  }, [active, client, hasPublished]);
  // An aborted response and a new request for the same watch can overlap,
  // including a reconnect or a return from a different page.
  const batch = useMemo(() => ({ saved, refresh, online, active: ws.active }), [saved, refresh, online, ws.active]);
  useEffect(() => {
    if (!batch.online || !batch.saved || !batch.active) return;
    const controller = new AbortController();
    const signal = controller.signal;
    // Serial lookups keep revisiting a workspace from flooding the catalog.
    async function check() {
      for (const w of batch.saved) {
        if (!w.view.bbox || signal.aborted) continue;
        const record = (result) => {
          if (!signal.aborted) setLive((prev) => ({ batch, values: { ...(prev.batch === batch ? prev.values : {}), [w.id]: result } }));
        };
        try {
          const end = today();
          const response = await searchGranules({ bbox: w.view.bbox, product: productOf(w.view), start: w.since, end, limit: 50 }, signal);
          const dates = response.granules.map((g) => g.start?.slice(0, 10)).sort();
          if (dates.some((d) => !day(d) || d < w.since || d > end) || (response.hits > 0 && !dates.length)) {
            record({ error: "Catalog returned incomplete dates. Try again later." });
          } else {
            record({ latest: dates.at(-1), partial: response.hits > dates.length });
          }
        } catch { record({ error: "Catalog unavailable. Try again later." }); }
      }
    }
    check();
    return () => controller.abort();
  }, [batch]);
  const items = (saved ?? []).map((record) => {
    const w = { ...record, product: productOf(record.view) };
    const { view } = w;
    if (view.bbox) {
      const result = live.batch === batch && live.values[w.id];
      if (!online) return { ...w, error: "Offline. Reconnect to check NASA’s catalog." };
      return { ...w, ...(result || { checking: true }) };
    }
    const waiting = view.site ? ws.data.loading : ws.data.landChange == null;
    if (waiting) return online ? { ...w, checking: true } : { ...w, error: "No offline record available." };
    const latest = view.site ? ws.data.sites?.find((s) => s.slug === view.site)?.last_date
      : ws.data.landChange?.sites?.find((s) => s.slug === view.place)?.passes?.map((p) => p.date).filter(day).sort().at(-1);
    return day(latest) ? { ...w, latest } : { ...w, error: "No current record available." };
  });
  const candidate = watchCandidate(ws);
  const update = (id, value) => {
    const current = read();
    if (!current) { setProblem(UNREADABLE); return; }
    if (JSON.stringify(current.find((w) => w.id === id)) !== JSON.stringify(saved?.find((w) => w.id === id))) {
      setSaved(current);
      setProblem("This watch changed in another tab. Check its latest settings before trying again.");
      return;
    }
    const next = current.filter((w) => w.id !== id);
    if (value) next.push({ id, view: value.view, name: value.name, since: value.since });
    try {
      const raw = JSON.stringify(next);
      window.localStorage.setItem(KEY, raw);
      if (window.localStorage.getItem(KEY) !== raw) throw new Error();
      setSaved(next);
      setProblem("");
    } catch { setProblem("Watch changes could not be saved. Check available browser storage."); }
  };
  const reload = async () => {
    setRefresh((i) => i + 1);
    setChecking(true);
    try {
      await refreshPublished(client);
      setRefreshError("");
    } catch { setRefreshError(REFRESH_ERROR); }
    finally { setChecking(false); }
  };
  return { candidate: !items.some((w) => w.id === candidate?.id) && candidate, items, update, reload, readAgain,
    count: items.filter((w) => w.latest > w.since).length, checking: checking || items.some((w) => w.checking),
    problem: problem || refreshError, unreadable: problem === UNREADABLE };
}
