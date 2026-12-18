// The map workspace's state and behaviour, put together for WorkspaceApp.
//
// `ws`, the object this returns, is built up in order each render: server
// data and state first, then the selection in detail, the actions, the tour,
// the catalog and the land player, then what the map and the evidence card
// show. Each part reads what it needs from `ws`; the actions read it when
// they run, so they can use parts set up after them.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

import { useLandPlayer } from "../components/land/useLandPlayer.js";
import { LANGTANG, SYLHET } from "../components/tour/steps.js";
import { setWorkspaceContext } from "../platform/workspaceContext.js";
import { assetUrl } from "../services/api.js";
import { loadImage } from "../services/imageCache.js";
import { LAYERS, useLayerMapper } from "../services/layers.js";
import { useNotebook } from "../services/notebook.js";
import { findingQuery, storyQuery } from "../services/queries.js";
import { TOUR_BOX, TOUR_IMAGERY, TOUR_LINE, tourSeen } from "../services/tour.js";
import { useStableCallback } from "../services/useStableCallback.js";
import { siteQuery, useCatalog, useLandChange, useSite, useStories } from "./data/queries.js";
import { DEFAULT_MODE, findingParam, modeForPlace, modeFrom, parseFinding, storyListFrom } from "./navigation.js";
import { useSelection } from "./state/selection.js";
import { useInvestigationHistory } from "./state/useInvestigationHistory.js";
import { useWorkspaceUrl } from "./state/useWorkspaceUrl.js";
import { useTour } from "./tour/useTour.js";
import { useAreaCatalog } from "./useAreaCatalog.js";
import { NARROW_LAYOUT, useWorkspaceActions } from "./useWorkspaceActions.js";
import { catalogTargetOf, mapViewOf, selectionOf, siteImagesOf } from "./workspaceView.js";

function matchComparison(comparison, passes, { gallery = false } = {}) {
  if (!comparison || !passes) return null;
  const before = passes.findIndex((pass) => pass.date === comparison.from);
  const after = passes.findIndex((pass) => pass.date === comparison.to);
  return before >= 0 && after >= 0 && (gallery || after > before) ? { ...comparison, before, after } : null;
}

/** Server data (data/queries.js): the catalog, the gallery and the stories, and lookups into them. */
function useWorkspaceData() {
  const queryClient = useQueryClient();
  const catalog = useCatalog();
  const landChange = useLandChange();
  const stories = useStories();
  const { changeTypes } = catalog;
  return {
    ...catalog,
    queryClient,
    landChange,
    stories,
    storyIndex: new Map((stories?.stories ?? []).map((st) => [st.slug, st])),
    changeTypeOf: (id) => changeTypes.find((ct) => ct.id === id),
    // SME2 backscatter is drawn like the GCOV (crop) sites, so reuse their legend.
    backscatterLegend: changeTypes.find((ct) => ct.product === "GCOV")?.image_legend,
  };
}

/**
 * The workspace's own state beside the selection: the panel, the tab, the
 * drawing tool, an open evidence card, the save dialog and its note, the map
 * overlay's opacity, where portals go, and the elements focus moves between.
 * The URL it opened on sets where it starts (see also useWorkspaceUrl).
 */
function useWorkspaceUi(searchParams) {
  const finding = searchParams.get("finding");
  const [overlayOpacity, setOverlayOpacity] = useState(0.85);
  const [mapWarning, setMapWarning] = useState(null);
  // An evidence card opened from a link must show even on a phone, where the panel otherwise starts closed.
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia(NARROW_LAYOUT).matches || Boolean(finding));
  // Drawing tool in use: null, "area" (rectangle) or "line" (height profile).
  const [drawing, setDrawing] = useState(null);
  const [measuring, setMeasuring] = useState(false);
  const [namesShown, setNamesShown] = useState(true);
  const [basemap, setBasemap] = useState("labels");
  const [focused, setFocused] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  const [statusHost, setStatusHost] = useState(null);
  const [sideHost, setSideHost] = useState(null);
  const [mapToolsHost, setMapToolsHost] = useState(null);
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 1199px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1199px)");
    const change = () => setCompact(media.matches);
    media.addEventListener?.("change", change);
    return () => media.removeEventListener?.("change", change);
  }, []);
  const [timelineHost, setTimelineHost] = useState(null);
  const [layersHost, setLayersHost] = useState(null);
  // Where the map draws its drawing bar (instructions, Finish, Cancel).
  const [drawHost, setDrawHost] = useState(null);
  const [momentHost, setMomentHost] = useState(null);
  // Bumped to send the map back to the whole world (a back link, the default workspace).
  const [homeKey, setHomeKey] = useState(0);
  const [mode, setMode] = useState(() => modeFrom(searchParams.get("mode"), DEFAULT_MODE, { hasFinding: Boolean(finding) }));
  const [openFinding, setOpenFinding] = useState(() => parseFinding(finding));
  // The story list's view: "theme" or "latest" (`?list=latest`).
  const [storyList, setStoryList] = useState(() => storyListFrom(searchParams.get("list")));
  // The finding being saved, and the note after a save.
  const [saveDraft, setSaveDraft] = useState(null);
  const [shareDraft, setShareDraft] = useState(null);
  const [savedNote, setSavedNote] = useState(null);
  const view = useMapView();
  return {
    ...view,
    compact, sideHost, setSideHost, mapToolsHost, setMapToolsHost,
    mapWarning, setMapWarning, shareDraft, setShareDraft,
    namesShown, setNamesShown, measuring, setMeasuring, basemap, setBasemap, focused, setFocused, fitKey, setFitKey, statusHost, setStatusHost,
    overlayOpacity, setOverlayOpacity, panelOpen, setPanelOpen, drawing, setDrawing,
    timelineHost, setTimelineHost, layersHost, setLayersHost, drawHost, setDrawHost, momentHost, setMomentHost, homeKey, setHomeKey,
    mode, setMode, openFinding, setOpenFinding, storyList, setStoryList, saveDraft, setSaveDraft, savedNote, setSavedNote,
  };
}

// The viewer's choice of 2D map or 3D globe, kept in this browser.
export const MAP_VIEW_KEY = "nisar-map-view";
const savedMapView = () => {
  try {
    return window.localStorage.getItem(MAP_VIEW_KEY) === "3d" ? "3d" : "2d";
  } catch {
    return "2d";
  }
};

/** 2D map or 3D globe, remembered; and whether this browser can draw the globe. */
function useMapView() {
  const [mapView, setView] = useState(savedMapView);
  const [globeUnavailable, setGlobeUnavailable] = useState(false);
  const setMapView = (view) => {
    setView(view);
    try {
      window.localStorage.setItem(MAP_VIEW_KEY, view);
    } catch {
      // Storage blocked: the choice lasts for this visit.
    }
  };
  return { mapView, setMapView, restoreMapView: setView, globeUnavailable, setGlobeUnavailable };
}

/** The elements focus and scrolling move between. */
function useWorkspaceRefs() {
  return {
    cameraRef: useRef(null),
    rulerRef: useRef(null),
    sidebarRef: useRef(null),
    workspaceRef: useRef(null),
    mapTitleRef: useRef(null),
    mapFrameRef: useRef(null),
    evidenceRef: useRef(null),
    drawButtonRef: useRef(null),
    lineButtonRef: useRef(null),
    panelButtonRef: useRef(null),
  };
}

/** The guided tour and demo mode (tour/useTour.js), and what they ask of the workspace. */
function useWorkspaceTour(ws, searchParams) {
  const { act, data, sel, ui } = ws;
  const { hash } = useLocation();
  return useTour({
    active: ws.active,
    // The tour opens on a first visit, not when someone arrives on a specific
    // place or evidence card from a link; ?demo=1 opens demo mode.
    initial: {
      touring: () => Boolean(searchParams.get("demo"))
        || !(tourSeen() || searchParams.get("site") || searchParams.get("place") || searchParams.get("finding")
          || ["mine", "investigate", "stories"].includes(searchParams.get("mode"))
          || /^#(map|investigation)=/.test(hash)),
      demo: () => Boolean(searchParams.get("demo")),
    },
    workspace: {
      stopActivity: () => {
        act.cancelDraw();
        ui.setMeasuring(false);
        ui.setFocused(false);
        ui.setSaveDraft(null);
      },
      resetView: act.resetView,
      showInvestigate: (panel) => {
        ui.setMode("investigate");
        if (panel != null) ui.setPanelOpen(panel);
        else if (act.narrow()) ui.setPanelOpen(false);
      },
      actions: {
        // Demo mode's cards: the whole world, nothing selected, no panel.
        showWorld: () => {
          act.clearDrawing();
          ui.setOpenFinding(null);
          ui.setMode("investigate");
          ui.setPanelOpen(false);
          ui.setHomeKey((n) => n + 1);
        },
        // Start drawing a box ("area") or a line, as the Draw buttons do.
        draw: (tool) => {
          ui.setMode("investigate");
          ui.setDrawing(tool);
        },
        preloadDemo: () => preloadDemo(data),
        // Show this date of the land-change place on the map (its bar moves to it).
        focusLandDate: (date) => sel.setLandDates((d) => ({ ...d, to: date })),
        showList: () => {
          act.clearDrawing();
          ui.setOpenFinding(null);
          ui.setMode("stories");
          ui.setPanelOpen(true);
          ui.setHomeKey((n) => n + 1);
        },
        openStory: act.openStory,
        openShare: (open) => sel.setShareOpen(open),
        openSave: (signal) => {
          if (!ui.saveDraft) act.saveShownStoryMoment(signal);
        },
        closeSave: () => ui.setSaveDraft(null),
        openNotebook: () => {
          ui.setMode("mine");
          ui.setPanelOpen(true);
        },
        setScene: (scene) => setTourScene(ws, scene),
      },
    },
  });
}

/**
 * Fetch every frame demo mode shows (Kīlauea, Sylhet, Langtang) ahead of time,
 * so each timelapse plays at its own pace instead of waiting on downloads.
 */
function preloadDemo(data) {
  const urls = [
    ...(data.landChange?.imagery?.[TOUR_IMAGERY]?.passes ?? []).map((p) => p.image_url),
    ...(data.landChange?.sites?.find((x) => x.slug === LANGTANG)?.passes ?? []).map((p) => p.image_url),
  ];
  urls.forEach((u) => loadImage(assetUrl(u)));
  const sylhet = data.sites.find((x) => x.slug === SYLHET);
  if (!sylhet) return;
  // Through the cache, so opening Sylhet later in the demo is instant.
  data.queryClient
    .fetchQuery(siteQuery(sylhet.id))
    .then((s) => (s.scenes ?? []).forEach((scene) => scene.image_url && loadImage(assetUrl(scene.image_url))))
    .catch(() => {});
}

/**
 * Back in the tour: put the map as the step expects. A scene that's already
 * showing is left alone: redrawing the same box would clear its search
 * results without searching again.
 */
function setTourScene(ws, scene) {
  const { act, v } = ws;
  if (scene === "area") {
    if (v.aoi?.bbox === TOUR_BOX && !v.profileLine) act.cancelDraw();
    else act.selectArea(TOUR_BOX);
  } else if (scene === "line") {
    if (v.profileLine === TOUR_LINE) act.cancelDraw();
    else act.selectLine(TOUR_LINE);
  } else {
    act.clearDrawing();
  }
}

/** Restore only validated data. Never overwrite the recipient's saved globe preference. */
function restoreInvestigation(ws, incoming) {
  const { act, data, ui, sel } = ws;
  const view = incoming.snapshot?.view;
  const site = view?.site && data.sites.find((s) => s.slug === view.site);
  const place = view?.place && data.landChange?.sites.find((p) => p.slug === view.place && p.passes?.length);
  ui.setOpenFinding(null);
  if (!view || (view.site && !site) || (view.place && !place)) {
    act.goHome();
    ui.setMapWarning(view ? "This investigation’s imagery is no longer available." : "This investigation link is incomplete or invalid.");
    return;
  }
  const { from, to, layer, catalog } = view;
  const comparison = from && to ? { from, to, layer, restored: true } : null;
  const settings = {
    received: incoming.shared ? incoming.snapshot : null,
    camera: view.camera ?? null,
    evidenceOpen: view.evidenceOpen ?? !site,
    search: catalog ? { product: catalog.product, start: catalog.start, end: catalog.end } : null,
    explorer: catalog ? { restore: { mode: catalog.mode, layer: catalog.layer, date: catalog.date, granuleId: catalog.granuleId } } : null,
  };
  if (place) {
    const pair = matchComparison(comparison, place.passes, { gallery: true });
    const date = to ?? view.date;
    const valid = place.passes.some((pass) => pass.date === date);
    if ((comparison && !pair) || (date && !valid)) ui.setMapWarning("Some saved passes are unavailable. Check the dates shown.");
    const change = pair && place.passes[pair.before].hh_url && place.passes[pair.after].hh_url;
    sel.select({ kind: "place", slug: view.place }, {
      ...settings, comparison: pair, landShift: view.removeShift ?? true,
      inspection: pair && (layer !== "change" || change) ? view.inspection ?? null : null,
      landLayer: layer === "change" && !change ? "hh" : layer ?? null,
      landDates: pair ? { from, to } : valid ? { to: date } : null,
    });
  } else if (site) {
    sel.select({ kind: "site", id: site.id }, {
      ...settings, pendingDate: to ?? view.date, keepDate: true, previewDate: view.previewDate ?? null,
      inspection: view.inspection ?? null,
      siteLayer: layer ?? "color", comparison, catalogOpen: Boolean(catalog),
    });
  } else if (view.bbox) {
    const [w, s, e, n] = view.bbox;
    sel.select({ kind: "area", aoi: {
      bbox: view.bbox, latitude: (s + n) / 2, longitude: (w + e) / 2,
      label: view.label, clipped: view.clipped, drawn: view.drawn ?? true,
    } }, settings);
  } else {
    sel.select({ kind: "line", line: view.line }, { ...settings, profileView: { from, to, motion: view.motion } });
  }
  act.cancelDraw();
  ui.setMode(view.mode ?? "investigate");
  ui.setOverlayOpacity(view.opacity ?? 0.85);
  ui.setBasemap(view.basemap ?? "labels");
  ui.restoreMapView(view.mapView ?? "2d");
  act.revealSelection();
}

/**
 * Apply a navigation to the workspace: what its URL asks for. A link that
 * names a place but no tab moves off My findings (it has no view of a
 * place); a finding link keeps its card in view.
 */
function followUrl(ws, request, { pop, home, initial }) {
  const { act, data, ui, v, sel } = ws;
  ui.setMapWarning(null);
  if (request.investigation) {
    restoreInvestigation(ws, request.investigation);
    return;
  }
  if (pop && v.hasSelection) {
    sel.setInspection(null);
    ui.setBasemap("labels");
    sel.setCamera(null);
    ui.setOverlayOpacity(0.85);
    ui.restoreMapView("2d");
    sel.setReceived(null);
    sel.setLandShift(true);
    sel.setEvidenceOpen(!request.site);
    sel.setSiteBefore(null);
    sel.setSiteLayer("color");
    sel.setCatalogOpen(false);
    sel.setExplorer(null);
    sel.setSearch(null);
  }
  // The top bar's Workspace link, clicked while already here, goes to the
  // default workspace. (Arriving from another page keeps what was open.)
  if (home) {
    if (!ws.tour.touring) act.goHome();
    return;
  }
  const showLinkedPlace = (slug) => {
    if (!request.mode) ui.setMode((m) => (m === "mine" ? modeForPlace(m, data.storyIndex.has(slug)) : m));
    // The catalog may arrive after a visitor has already used the panel toggle.
    // Preserve that choice on initial load. Later selections still reveal the map.
    if (request.finding) ui.setPanelOpen(true);
    else if (initial) ui.setPanelOpen(ui.panelOpen);
  };
  // A tab (an old `mode=findings` link opens Stories or My findings).
  if (request.mode) ui.setMode((m) => modeFrom(request.mode, m, { hasFinding: Boolean(request.finding) }));
  // An evidence card.
  if (request.finding && findingParam(ui.openFinding) !== request.finding) {
    ui.setOpenFinding(parseFinding(request.finding));
    ui.setMode("stories");
    ui.setPanelOpen(true);
  }
  // The story list's view. A URL names it only while nothing is open, so a
  // missing one after a place or finding opened (or a plain /workspace link)
  // keeps the viewer's choice.
  if ((pop || request.mode) && !request.site && !request.place && !request.finding) {
    ui.setStoryList(storyListFrom(request.list));
  }
  // Back or Forward to a URL without a place or finding: close what is
  // open, so the panel shows the list the URL describes.
  if (pop && !request.site && !request.place && v.hasSelection) act.clearDrawing();
  if (pop && !request.finding && ui.openFinding) ui.setOpenFinding(null);
  // A gallery place; only places with passes open (a "checked, nothing visible" place has no images).
  const place = request.place && data.landChange?.sites.find((p) => p.slug === request.place && p.passes?.length);
  // A saved gallery entry may have disappeared since it was captured.
  // Never present the previous selection as the requested one.
  if (request.place && !place && !request.site && v.hasSelection) act.backToList();
  if (place) {
    if (place.slug !== v.landSlug) {
      act.selectLandChange(place.slug);
      showLinkedPlace(place.slug);
    }
    const comparison = matchComparison(request.comparison, place.passes, { gallery: true });
    sel.setComparison(comparison);
    if (comparison) {
      const { from, to, layer, before, after } = comparison;
      sel.setLandDates({ from, to });
      if (layer === "change") {
        sel.setLandLayer(place.passes[before].hh_url && place.passes[after].hh_url ? "change" : "hh");
      } else {
        sel.setLandLayer(Object.hasOwn(LAYERS, layer) ? layer : null);
      }
    } else {
      // A missing or unavailable date reopens the suggested pair, including
      // when going Back to a different view of the same place.
      const valid = request.date && place.passes.some((pass) => pass.date === request.date);
      sel.setLandDates(valid ? { to: request.date } : null);
      sel.setLandLayer(null);
    }
  }
  // A study site, by slug or id, on a date.
  const linked = request.site && data.sites.find((s) => s.slug === request.site || String(s.id) === request.site);
  const date = request.comparison?.to ?? request.date;
  if (linked && linked.id === v.selectedSiteId) {
    const index = date && v.site ? v.site.scenes?.findIndex((x) => x.date === date) ?? -1 : -1;
    if (index >= 0) sel.setSceneIndex(index);
    else if (date && !v.site) sel.setPendingDate(date);
    if (request.comparison) {
      // A new link for the same site supersedes its prior reference date.
      sel.setSiteBefore(null);
      sel.setKeepDate(true);
      sel.setCatalogOpen(false);
    }
  } else if (linked) {
    act.selectSite(linked.id);
    sel.setPendingDate(date);
    // A plain story link may request the image at either end of a change.
    // Only an explicit pair or finding has chosen the interval as well.
    sel.setKeepDate(Boolean(request.comparison || request.finding || request.mode === "investigate"));
    showLinkedPlace(linked.slug);
  }
  if (linked) sel.setComparison(request.comparison);
  // ?demo=1 (the search menu's "Demo mode"); the URL then drops it.
  if (request.demo && !ws.tour.demo) ws.tour.startDemo();
}

/** The URL (state/useWorkspaceUrl.js): links, Back / Forward, the top bar. */
function useWorkspaceNavigation(ws) {
  const { data, ui, v, sel } = ws;
  // Follow the actual slider and reference pass after a comparison link
  // opens. An untouched place keeps its short, undated URL.
  const date = v.landSite ? sel.landDates?.to : v.site ? v.shownDate : sel.pendingDate;
  let comparison = v.site ? ws.images.comparison : sel.comparison;
  if (v.landSite && (sel.landDates?.from || sel.landLayer)) {
    comparison = { ...ws.land.compared, layer: sel.landLayer && ws.land.layer };
  } else if (v.site && (sel.siteBefore || ws.images.comparison)) {
    comparison = {
      from: sel.siteBefore ?? ws.images.comparison.from,
      to: v.shownDate,
      layer: ws.images.comparison?.layer || sel.siteLayer !== "color" ? sel.siteLayer : null,
    };
  }
  const presentation = ws.notebook.presentation;
  return useWorkspaceUrl({
    active: ws.active,
    slideId: presentation?.items[presentation.index]?.id,
    // A link waits for the site list (and keeps its address if the list
    // can't be had: the backend may only be starting).
    ready: { sites: !data.loading && !data.error, places: data.landChange != null },
    // A site is in the URL from the moment it is picked: its date once its
    // passes arrive (until then, the date it was asked for).
    view: {
      mode: ui.mode,
      site: data.sites.find((s) => s.id === v.selectedSiteId)?.slug ?? null,
      date,
      place: v.landSlug,
      finding: ui.openFinding,
      list: ui.storyList,
      comparison,
      mapState: ws.mapState,
      inspection: sel.inspection,
      received: sel.received,
    },
    onNavigate: (request, how) => followUrl(ws, request, how),
  });
}

/**
 * Side effects of what is shown: an open evidence card's place goes on the
 * map, the saved note fades, a phone scrolls the whole map into view while
 * drawing, and the AI assistant hears what is on screen.
 */
function useWorkspaceEffects(ws) {
  const { data, ui, refs, act, v } = ws;
  const requested = ws.sel.received?.view;
  const restoredPair = ws.sel.comparison?.restored;
  const { setMapWarning } = ui;
  const missing = v.site && ((requested?.date && !v.site.scenes?.some((s) => s.date === requested.date))
    || (ws.sel.previewDate && v.displayScene?.date !== ws.sel.previewDate) || (restoredPair && !ws.images.comparison));
  const { inspection, setInspection } = ws.sel;
  const inspectionBlocked = ws.globeShown || ui.drawing || ui.measuring || ws.sel.catalogOpen ||
    ws.tour.touring || ws.tour.demo || missing ||
    ((inspection?.mode === "change" || inspection?.mode === "counted") && !ws.land.changing);
  useEffect(() => {
    if (inspection && inspectionBlocked) setInspection(null);
  }, [inspection, inspectionBlocked, setInspection]);
  useEffect(() => {
    if (missing) setMapWarning("Some saved passes are unavailable. Check the dates shown.");
  }, [missing, setMapWarning]);
  // The open evidence card's finding (shared with the card through the
  // query cache) goes on the map once it and the site list have loaded.
  const { data: openFindingData } = useQuery(findingQuery(ui.openFinding?.slug, ui.openFinding?.moment ?? null));
  const showOpenFinding = useStableCallback((finding) => act.showFindingOnMap(finding, { focusMap: false }));
  useEffect(() => {
    if (openFindingData && !data.loading) showOpenFinding(openFindingData);
  }, [openFindingData, data.loading, showOpenFinding]);

  const { savedNote, setSavedNote } = ui;
  useEffect(() => {
    if (!savedNote) return undefined;
    const timer = setTimeout(() => setSavedNote(null), 6000);
    return () => clearTimeout(timer);
  }, [savedNote, setSavedNote]);

  // On a phone the map is taller than the space left under the header: bring
  // all of it into view while drawing, so the bar at its foot can be seen.
  const { drawing } = ui;
  const { mapFrameRef } = refs;
  useEffect(() => {
    if (drawing && window.matchMedia(NARROW_LAYOUT).matches) mapFrameRef.current?.scrollIntoView?.({ block: "end" });
  }, [drawing, mapFrameRef]);

  const { site, displayScene, aoi, profileLine, landSlug } = v;
  const shownDate = displayScene?.date;
  const { mode, openFinding } = ui;
  useEffect(() => {
    setWorkspaceContext({
      site: site ? { id: site.id, slug: site.slug, name: site.name, change_type: site.change_type, product: site.product, bbox: site.bbox } : null,
      date: shownDate,
      area: aoi ? { bbox: aoi.bbox, drawn: Boolean(aoi.drawn) } : null,
      profileLine: profileLine ?? null,
      landChange: landSlug,
      mode,
      finding: openFinding,
    });
  }, [site, shownDate, aoi, profileLine, landSlug, mode, openFinding]);
}

/** A study site's pass on the map, in the image layer chosen. */
function useSiteImages(ws) {
  const { site, activeStory, storyDetail, displayScene } = ws.v;
  const { siteLayers, items } = siteImagesOf(site, displayScene);
  const { comparison: request, siteLayer, setSiteLayer } = ws.sel;
  // A story opens on its own change, even if the first chart segment
  // or the latest pass is different. Never override a link or a manual edit.
  const hero = storyDetail?.saw?.moments?.[storyDetail.hero_moment ?? 0];
  const { pendingDate } = ws.sel;
  if (activeStory && !ws.tour.touring && !ws.ui.openFinding && !ws.sel.keepDate && !request
    && !ws.sel.siteBefore && ws.sel.sceneIndex == null
    && hero?.stat === "change" && hero.start < hero.end
    && (!pendingDate || pendingDate === hero.end || pendingDate === hero.start)
    && [hero.start, hero.end].every((date) => site?.scenes?.some((s) => s.date === date))) {
    ws.sel.setKeepDate(true);
    ws.sel.setPendingDate(hero.end);
    ws.sel.setSiteBefore(hero.start);
    if (pendingDate === hero.start) ws.sel.setPreviewDate(hero.start);
    if (hero.layer && siteLayer === "color") setSiteLayer(hero.layer);
  }
  const comparison = useMemo(() => matchComparison(request, site?.scenes, { gallery: request?.restored }), [request, site]);
  const linkedLayer = siteLayers?.find(({ id, disabled }) => !disabled && id === comparison?.layer)?.id;
  // A linked comparison that names a layer shows it, once per comparison
  // (the passes it matches arrive after the link is read).
  const [layerFor, setLayerFor] = useState(null);
  if (linkedLayer && comparison !== layerFor) {
    setLayerFor(comparison);
    setSiteLayer(linkedLayer);
  } else if (site && siteLayer !== "color" && !siteLayers?.some((l) => !l.disabled && l.id === siteLayer)) {
    setSiteLayer("color");
  }
  const mapSiteUrl = useLayerMapper(siteLayers ? siteLayer : "color", items);
  return { siteLayers, mapSiteUrl, comparison };
}

/**
 * The map workspace, as one object (see the top of this file). `active`
 * says whether it is the page shown.
 */
export function useWorkspace(active) {
  const [searchParams] = useSearchParams();
  const ws = { active };
  ws.data = useWorkspaceData();
  // What is selected, and how it is viewed (state/selection.js): at most one
  // target whose view settings all start afresh with each new selection.
  const [selection, selectionActions] = useSelection({ keepDate: Boolean(searchParams.get("date")) });
  ws.sel = { ...selection, ...selectionActions };
  ws.ui = useWorkspaceUi(searchParams);
  ws.refs = useWorkspaceRefs();
  const notebook = useNotebook();
  const [presentation, setPresentation] = useState(null);
  ws.notebook = { ...notebook, presentation, setPresentation };
  const selectedSiteId = selection.target?.kind === "site" ? selection.target.id : null;
  // The selected site as fetched (null until its passes arrive; keyed by
  // site, so an answer for an earlier pick never shows), and another try.
  ws.siteQuery = useSite(selectedSiteId);
  ws.v = selectionOf({ sel: ws.sel, site: ws.siteQuery.data, siteError: ws.siteQuery.error, data: ws.data, mode: ws.ui.mode, openFinding: ws.ui.openFinding });
  // Subscribe to the story panel's data without starting a separate request.
  ws.v.storyDetail = useQuery({ ...storyQuery(ws.v.story?.slug), enabled: false }).data;
  ws.act = useWorkspaceActions(ws);
  ws.tour = useWorkspaceTour(ws, searchParams);
  ws.catalog = useAreaCatalog({
    target: catalogTargetOf({ v: ws.v, data: ws.data, catalogOpen: selection.catalogOpen, touring: ws.tour.touring }),
    search: selection.search,
    explorer: selection.explorer,
    setSearch: ws.sel.setSearch,
    setExplorer: ws.sel.setExplorer,
    opacity: ws.ui.overlayOpacity,
    backscatterLegend: ws.data.backscatterLegend,
  });
  // A gallery place's player, or the tour's box played like one: the dates
  // compared, the layer, the change map and the image on the map.
  ws.land = useLandPlayer({
    site: ws.v.tourPlace ?? ws.v.landSite,
    dbRange: ws.data.landChange?.db_range,
    dates: selection.landDates,
    layer: selection.landLayer,
    removeShift: selection.landShift,
    setDates: ws.sel.setLandDates,
  });
  // The globe, when chosen, except in the tour and the demo (their steps point at the 2D map).
  ws.globeShown = ws.ui.mapView === "3d" && !ws.ui.globeUnavailable && !ws.tour.touring && !ws.tour.demo;
  ws.images = useSiteImages(ws);
  ws.map = mapViewOf({ ...ws, ...ws.images, opacity: ws.ui.overlayOpacity });
  ws.draft = ws.act.viewDraft();
  ws.mapState = ws.draft && {
    ...ws.draft.view,
    mode: ws.ui.mode,
  };
  ws.navigationReady = useWorkspaceNavigation(ws);
  ws.history = useInvestigationHistory({
    mapState: ws.mapState,
    empty: !ws.sel.target,
    ready: ws.navigationReady && !ws.tour.touring && !ws.tour.demo,
  });
  useWorkspaceEffects(ws);
  return ws;
}
