// The workspace and its URL (`?mode=…&site=…&date=…`, `&place=…`, `&finding=…`).
//
// The workspace's state is the source of truth, not the URL: the workspace
// stays mounted while the docs are read (platform/WorkspaceHost.jsx), with a
// /docs URL, and the plain /workspace link brings back what was open. Map
// settings and drawings travel in the fragment. The URL is two things:
//
//   In:  each navigation to the workspace (a link, Back / Forward, the top
//        bar) is applied once, by `onNavigate`, when the data it names (the
//        site list, the gallery) has loaded.
//   Out: otherwise the URL follows what is shown (`view`). A new tab, place
//        or finding is a step for Back; a new date is not.
//
// Until a navigation has been applied the URL is left as it is, so a link
// isn't overwritten while its site loads.

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useNavigationType, useSearchParams } from "react-router-dom";

import { useStableCallback } from "../../services/useStableCallback.js";
import { historyAction, readWorkspaceUrl, workspaceParams } from "../navigation.js";
import { mapHash, readInvestigation } from "../investigation.js";

// Marks the URL changes made here, so they aren't applied back as navigations.
const MIRRORED = "workspaceMirror";

const geometry = (view) => JSON.stringify(view?.bbox ?? view?.line ?? null);

function extraMapState(v) {
  const chartChanged = v?.evidenceOpen != null && v.evidenceOpen !== !v.site;
  return v && (v.camera || v.basemap || v.bbox || v.line || v.catalog || v.mapView === "3d" || v.opacity !== 0.85
    || v.removeShift === false || v.previewDate || chartChanged
    || (v.site && (v.layer !== "color" || v.from >= v.to)));
}

// A shared link stays intact through asynchronous data loading. Once the
// map changes its address describes the new view, without the sender's notes.
function stillShared(original, current) {
  if (!current) return false;
  if (original.previewDate !== current.previewDate) return false;
  return ["site", "place", "bbox", "line", "mode", "from", "to", "date", "motion", "layer", "opacity", "mapView",
    "removeShift", "evidenceOpen", "catalog", "camera", "basemap"].every((key) => {
    if (key === "basemap") return (original.basemap ?? "labels") === (current.basemap ?? "labels");
    if (key === "camera") return JSON.stringify(original.camera) === JSON.stringify(current.camera);
    if (key === "catalog") {
      const expected = original.catalog;
      const shown = current.catalog;
      return expected ? shown && Object.keys(expected).every((k) => expected[k] === shown[k]) : !shown;
    }
    return original[key] == null || JSON.stringify(original[key]) === JSON.stringify(current[key]);
  });
}

/**
 * @param {object} options
 * @param {boolean} options.active  the workspace is the page shown
 * @param {{ sites: boolean, places: boolean }} options.ready  the site list / gallery has loaded (or failed)
 * @param {object} options.view  what is shown, as workspaceParams takes it
 * @param {string} [options.slideId]  current presentation slide, if any
 * @param {(request: ReturnType<typeof readWorkspaceUrl>, how: { pop: boolean, home: boolean, initial: boolean }) => void} options.onNavigate
 *   apply a navigation: `pop` for Back / Forward, `home` for the workspace's
 *   own address (no parameters) opened from inside the workspace
 */
export function useWorkspaceUrl({ active, ready, view, slideId, onNavigate }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const incoming = useMemo(() => readInvestigation(location.hash), [location.hash]);
  const navigationType = useNavigationType();
  // The navigation (location.key) last applied to the workspace.
  const [appliedKey, setAppliedKey] = useState(null);
  // Was the workspace showing before the latest navigation?
  const seen = useRef({ key: null, active: false, fromWorkspace: false });
  // The latest onNavigate, called from the effect below without re-running it.
  const apply = useStableCallback(onNavigate);

  // In: apply each navigation once, when what it names can be found.
  useEffect(() => {
    if (seen.current.key !== location.key) {
      seen.current = { key: location.key, active, fromWorkspace: seen.current.active };
    }
    if (!active || appliedKey === location.key) return;
    const pop = navigationType === "POP";
    // A late slide must not replace the panel the user has just returned to.
    // Back and Forward still apply these URLs like any other history entry.
    const slide = location.state?.presentationSlide;
    if (!pop && (location.state?.[MIRRORED] || (slide != null && slide !== slideId))) {
      setAppliedKey(location.key);
      return;
    }
    const request = incoming ? { ...incoming.snapshot?.view, investigation: incoming } : readWorkspaceUrl(searchParams);
    if ((request.site && !ready.sites) || (request.place && !ready.places)) return;
    const home = seen.current.fromWorkspace && navigationType === "PUSH" && !location.search && !incoming;
    apply(request, { pop, home, initial: appliedKey === null });
    setAppliedKey(location.key);
  }, [active, appliedKey, apply, incoming, slideId, location.key, location.state, location.search, navigationType, searchParams, ready.sites, ready.places]);

  // Out: once the latest navigation is applied, the URL follows the view.
  const next = new URLSearchParams(workspaceParams(view)).toString();
  const current = view.mapState;
  const preserve = incoming?.shared && view.received && stillShared(incoming.snapshot.view, current)
    && JSON.stringify(incoming.snapshot.view.inspection ?? null) === JSON.stringify(view.inspection ?? null);
  const hash = extraMapState(current) ? mapHash(current) : "";
  const sameDrawing = geometry(current) === geometry(incoming?.snapshot?.view);
  const pending = view.site && !current && incoming?.snapshot?.view.site === view.site;
  useEffect(() => {
    if (!active || appliedKey !== location.key || preserve || pending) return;
    if (next === searchParams.toString() && hash === location.hash) return;
    navigate({ search: next, hash }, {
      replace: incoming?.invalid || (sameDrawing && historyAction(searchParams, next) === "replace"),
      state: { [MIRRORED]: true },
    });
  }, [active, appliedKey, location.key, location.hash, next, hash, sameDrawing, preserve, pending,
    incoming?.invalid, searchParams, navigate]);
  return active && appliedKey === location.key && !pending;
}
