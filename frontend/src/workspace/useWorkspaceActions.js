import { marketLink } from "../services/marketLink.js";
// What the workspace does when the viewer (or the tour, or a link) asks:
// select a place, area or line, open a story or an evidence card, save a
// finding, draw, switch tabs. The handlers read the workspace (`ws`, built by
// useWorkspace) when they run, so the parts set up after them in the same
// render (the tour, the catalog, the land player) are there by then.

import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { savedPlaceParams } from "../services/notebook.js";
import { storyQuery } from "../services/queries.js";
import { TOUR_BOX, TOUR_IMAGERY, TOUR_LINE } from "../services/tour.js";
import { pauseAllPlayback } from "../services/usePlayback.js";
import {
  addPairEvidence, captureFraming,
  momentDraft as buildMomentDraft,
  placeDraft as buildPlaceDraft,
  viewDraft as buildViewDraft,
} from "./drafts.js";
import { aoiAround, areaForPlace } from "./mapLayers.js";
import { investigationPath, validInvestigationView } from "./investigation.js";
import { storyPair } from "./research/measure.js";
import { DEFAULT_MODE, modeForPlace } from "./navigation.js";

export const NARROW_LAYOUT = "(max-width: 760px)";
const narrow = () => window.matchMedia(NARROW_LAYOUT).matches;

/** Drawing tools, revealing a selection, and moving between panels and tabs. */
function useLayoutActions(ws) {
  const { ui, refs, sel } = ws;
  const { setDrawing } = ui;
  const { setMeasuring } = ui;
  const cancelDraw = useCallback(() => {
    setDrawing(null);
    setMeasuring(false);
  }, [setDrawing, setMeasuring]);
  const stopDraw = useCallback(() => {
    const button = ui.drawing === "line" ? refs.lineButtonRef : refs.drawButtonRef;
    cancelDraw();
    button.current?.focus({ preventScroll: true });
  }, [cancelDraw, ui.drawing, refs.lineButtonRef, refs.drawButtonRef]);
  return {
    narrow,
    cancelDraw,
    stopDraw,
    // 2D map or 3D globe (a drawing carries on in the other).
    setMapView: (view) => {
      if (view !== ui.mapView) {
        const current = refs.cameraRef.current?.() ?? sel.camera;
        sel.setOtherCamera(current ?? null);
        sel.setCamera(sel.otherCamera?.length === (view === "3d" ? 6 : 3) ? sel.otherCamera : null);
        setMeasuring(false);
      }
      ui.setMapView(view);
    },
    fitSelection: () => {
      sel.setCamera(null);
      ui.setFitKey((key) => key + 1);
    },
    // No WebGL: back to the 2D map, and the 3D button says why.
    globeUnavailable: () => ui.setGlobeUnavailable(true),
    toggleDraw: (tool = "area") => {
      setMeasuring(false);
      if (ui.drawing !== tool) {
        ui.setMode("investigate");
        if (narrow()) ui.setPanelOpen(false);
        else refs.workspaceRef.current?.scrollTo({ top: 0 });
      }
      setDrawing((current) => (current === tool ? null : tool));
    },
    // Something was selected: show its panel beside the map, or on a phone
    // (where the panel would cover the map) the map itself.
    revealSelection: () => {
      // A link can finish loading while the user is already in Research
      // tools. Move focus only when the panel or its contents go away.
      const focused = document.activeElement;
      if (refs.sidebarRef.current?.contains(focused) && (narrow() || focused.closest(".sidebar-scroll"))) {
        refs.mapTitleRef.current?.focus({ preventScroll: true });
      }
      if (narrow()) {
        ui.setPanelOpen(false);
        refs.mapTitleRef.current?.scrollIntoView({ block: "nearest" });
      } else {
        ui.setPanelOpen(true);
        refs.workspaceRef.current?.scrollTo({ top: 0 });
      }
    },
    // A panel's back link: nothing selected, this tab's list, the whole world.
    backToList: () => {
      sel.clear();
      cancelDraw();
      ui.setPanelOpen(true);
      ui.setHomeKey((n) => n + 1);
      refs.panelButtonRef.current?.focus({ preventScroll: true });
      if (narrow()) window.scrollTo({ top: 0, behavior: "instant" });
    },
    // The default workspace: Stories, nothing selected, the whole world.
    resetView: () => {
      ui.setFocused(false);
      sel.clear();
      ui.setMode(DEFAULT_MODE);
      ui.setPanelOpen(!narrow());
      ui.setHomeKey((n) => n + 1);
    },
    // A tab switches mode and opens its panel, on every screen size. What is
    // on the map stays, so the same place can be read in another tab.
    switchMode: (next) => {
      cancelDraw();
      ui.setMode(next);
      ui.setPanelOpen(true);
      if (!ui.panelOpen && narrow()) window.scrollTo({ top: 0, behavior: "instant" });
    },
    // One toggle for the side panel; the tabs and each panel's own back link do the rest.
    togglePanel: () => {
      cancelDraw();
      ui.setPanelOpen((open) => !open);
      if (!ui.panelOpen && narrow()) window.scrollTo({ top: 0, behavior: "instant" });
    },
    // "Clear" removes a drawing and nothing else: the map stays where it is.
    clearDrawing: () => {
      sel.clear();
      cancelDraw();
    },
    scrollToMap: () => {
      if (narrow()) refs.mapTitleRef.current?.scrollIntoView({ block: "nearest" });
    },
  };
}

/** Selecting a study site, a gallery place, an area (clicked or drawn) or a line. */
function selectionActions(ws, layout) {
  const { data, sel, ui, siteQuery, v } = ws;
  const { cancelDraw, revealSelection } = layout;
  const selectSite = (id) => {
    if (id !== v.selectedSiteId) sel.select({ kind: "site", id });
    else if (v.siteError) siteQuery.retry();
    cancelDraw();
    revealSelection();
  };
  const selectLandChange = (slug) => {
    sel.select({ kind: "place", slug });
    cancelDraw();
    revealSelection();
  };
  // A rectangle drawn with the map's draw tool. The tours draw only at
  // Kīlauea, so during one any box becomes the suggested box: the sharp
  // imagery rendered for it then plays, never NASA's coarse browse images of
  // whole orbit frames (which differ in size from pass to pass). `place`
  // names a box found by place search ({label, clipped}).
  const selectArea = (drawn, place = null) => {
    const snapped = ws.tour.touring ? TOUR_BOX : null;
    const bbox = snapped ?? drawn;
    ui.setMode("investigate");
    sel.select({
      kind: "area",
      aoi: {
        latitude: (bbox[1] + bbox[3]) / 2,
        longitude: (bbox[0] + bbox[2]) / 2,
        bbox,
        drawn: true,
        imagery: snapped ? TOUR_IMAGERY : null,
        ...(place && !snapped ? { label: place.label, clipped: Boolean(place.clipped) } : {}),
      },
    });
    cancelDraw();
    revealSelection();
  };
  // A line drawn with the line tool: height profile over time. Likewise any
  // line drawn during a tour becomes the suggested one (its result ships with the app).
  const selectLine = (line) => {
    const snapped = ws.tour.touring ? TOUR_LINE : null;
    ui.setMode("investigate");
    ws.tour.setSnapped(Boolean(snapped));
    sel.select({ kind: "line", line: snapped ?? line });
    cancelDraw();
    revealSelection();
  };
  // A marker on the map opens its place in a tab that has a view of it.
  const openFromMap = (slug, open) => {
    ui.setMode(modeForPlace(ui.mode, data.storyIndex.has(slug)));
    open();
  };
  return {
    selectSite,
    selectLandChange,
    selectArea,
    selectLine,
    // A place found by name: its box (or the middle of a big one) as a search area.
    selectPlace: (place) => {
      const area = areaForPlace(place);
      selectArea(area.bbox, area);
    },
    selectPoint: ({ latitude, longitude }) => {
      ui.setMode("investigate");
      sel.select({ kind: "area", aoi: aoiAround(latitude, longitude) });
      revealSelection();
    },
    // Stories: a story is a study site or a gallery place with a question.
    selectStory: (story) => {
      if (story.source !== "site") return selectLandChange(story.slug);
      const target = data.sites.find((s) => s.slug === story.slug);
      if (target) selectSite(target.id);
    },
    selectSiteOnMap: (id) => openFromMap(data.sites.find((s) => s.id === id)?.slug, () => selectSite(id)),
    selectPlaceOnMap: (slug) => openFromMap(slug, () => selectLandChange(slug)),
  };
}

/** Show a date of the selected site: at once if its passes are here, else once they arrive. */
function showSiteDate(ws, date) {
  const { v, sel } = ws;
  const i = date && v.site ? v.site.scenes?.findIndex((x) => x.date === date) ?? -1 : -1;
  if (i >= 0) sel.setSceneIndex(i);
  else if (date) sel.setPendingDate(date);
}

/** Opening a story, an evidence card or a saved finding, and the dates a story asks for. */
function useStoryActions(ws, layout) {
  const navigate = useNavigate();
  const { data, sel, ui, refs, v } = ws;
  const { cancelDraw, narrow: isNarrow, scrollToMap } = layout;
  // A curated story by slug, on a date and layer. Opening the one already
  // shown only moves its date and layer, so its chart and story stay put.
  const openStory = (slug, { date = null, layer = null, panel = null } = {}) => {
    const story = data.storyIndex.get(slug);
    cancelDraw();
    ui.setOpenFinding(null);
    ui.setMode("stories");
    ui.setPanelOpen(panel ?? !isNarrow());
    if (story && story.source !== "site") {
      if (slug !== v.landSlug) sel.select({ kind: "place", slug });
      sel.setLandLayer(layer);
      if (date) sel.setLandDates((d) => ({ ...d, to: date }));
      return;
    }
    const target = data.sites.find((s) => s.slug === slug);
    if (!target) return;
    if (target.id === v.selectedSiteId) showSiteDate(ws, date);
    else sel.select({ kind: "site", id: target.id }, { pendingDate: date });
    sel.setKeepDate(Boolean(date));
    if (layer) sel.setSiteLayer(layer);
  };
  // Put a finding's place and pass on the map. An open card's place goes on
  // the map by itself (`focusMap: false`, so the card stays in view on a
  // phone); the card's "Show on map" button also brings the map forward.
  const showFindingOnMap = (finding, { focusMap = true } = {}) => {
    if (finding.story.source === "site") {
      const target = data.sites.find((s) => s.slug === finding.site.slug);
      if (!target) return;
      if (target.id === v.selectedSiteId) {
        showSiteDate(ws, finding.claim.end);
        sel.setKeepDate(true);
      } else {
        sel.select({ kind: "site", id: target.id }, { pendingDate: finding.claim.end, keepDate: true });
      }
    } else if (finding.site.slug !== v.landSlug) {
      sel.select({ kind: "place", slug: finding.site.slug });
    }
    cancelDraw();
    if (focusMap && isNarrow()) {
      ui.setPanelOpen(false);
      refs.mapTitleRef.current?.scrollIntoView({ block: "nearest" });
    }
  };
  // Put a saved finding back on the map: its place, date and layer.
  const showSavedFinding = (finding) => {
    if (finding.kind === "market") return navigate(marketLink(finding.market.search));
    const view = finding.view ?? {};
    // A presentation can advance or exit before the router commits this slide.
    const options = ws.notebook.presentation ? { state: { presentationSlide: finding.id } } : undefined;
    if (view.mapView || view.bbox || view.line || view.catalog || view.site && view.layer) {
      if (!validInvestigationView(view)) {
        ui.setMapWarning("This saved map has invalid coordinates or settings.");
        return;
      }
      navigate(investigationPath(view), options);
    } else if (view.place) {
      // The gallery link waits for its passes and works without a curated story.
      cancelDraw();
      ui.setOpenFinding(null);
      ui.setPanelOpen(!isNarrow());
      navigate({ search: new URLSearchParams(savedPlaceParams(finding)).toString() }, options);
    } else if (view.site) {
      openStory(view.site, { date: view.date, layer: view.layer, panel: !isNarrow() });
      if (!data.storyIndex.has(view.site)) ui.setMode("investigate");
    }
    scrollToMap();
  };
  return {
    openStory,
    showFindingOnMap,
    showSavedFinding,
    // A report on this place changes the comparison in situ. No route
    // transition, sidebar switch or automatic fit to the whole study.
    applyResult: (view) => {
      const { from, to, layer } = view;
      const { camera } = captureFraming(ws, { view }).view;
      if (camera) sel.setCamera(camera);
      sel.setInspection(null);
      sel.setReceived(null);
      sel.setComparison({ from, to, layer, restored: true });
      if (view.place) {
        sel.setLandDates({ from, to });
        sel.setLandLayer(layer);
      } else {
        sel.setKeepDate(true);
        sel.setSiteBefore(null);
        showSiteDate(ws, to);
        sel.setSiteLayer(layer);
      }
      if (isNarrow()) ui.setPanelOpen(false);
      scrollToMap();
    },
    openFindingCard: (ref) => {
      ui.setOpenFinding(ref ? { slug: ref.slug, moment: ref.moment ?? null, title: ref.title, label: ref.label } : null);
      sel.setShareOpen(false);
      if (!ref) return;
      ui.setMode("stories");
      ui.setPanelOpen(true);
    },
  };
}

/** A date asked for from a chart or a story: the area's explorer, or the site's pass. */
function dateActions(ws, layout) {
  const { sel, v } = ws;
  // Closing a site's catalog drops its search; opening it again starts afresh.
  const toggleCatalog = (open) => {
    sel.setCatalogOpen(open);
    if (open) return;
    sel.setSearch(null);
    sel.setExplorer(null);
  };
  const returnToStudy = () => {
    toggleCatalog(false);
    ws.refs.mapTitleRef.current?.focus({ preventScroll: true });
  };
  const selectMoment = (moment) => {
    sel.setPreviewDate(null);
    sel.setComparison(null);
    const pair = moment?.stat === "change" && moment.start < moment.end && (moment.focus ?? moment.end) === moment.end;
    sel.setSiteBefore(pair && v.site?.scenes?.some((s) => s.date === moment.start) ? moment.start : null);
  };
  const selectAnalysisDate = (date) => {
    if (v.aoi) return ws.catalog.actions.selectDate(date);
    // The record can arrive before the passes: show this date once they do.
    if (!v.site) {
      if (v.selectedSiteId !== null && !sel.keepDate) sel.setPendingDate(date);
      return undefined;
    }
    const index = v.site.scenes?.findIndex((item) => item.date === date) ?? -1;
    if (index >= 0) sel.setSceneIndex(index);
    return undefined;
  };
  // A cursor move is a preview. Only the date editor or an explicit
  // moment selection should replace an existing pair.
  const previewPass = (date) => {
    if (!v.site?.scenes?.some((s) => s.date === date)) return selectAnalysisDate(date);
    if (sel.catalogOpen) returnToStudy();
    sel.setInspection(null);
    sel.setKeepDate(true);
    const story = v.activeStory && storyPair(v.storyDetail, v.shownDate);
    const applied = sel.siteBefore ?? ws.images.comparison?.from;
    if (!applied && story?.to !== v.shownDate) return selectAnalysisDate(date);
    if (!applied) sel.setSiteBefore(story.from);
    sel.setPreviewDate(date === v.shownDate ? null : date);
  };
  return {
    previewPass,
    previewChartDate: (date) => {
      pauseAllPlayback();
      previewPass(date);
    },
    toggleCatalog,
    returnToStudy,
    selectAnalysisDate,
    selectMoment,
    // A story's chart or text asks for a date (and maybe a layer) of its site.
    onStorySelectDate: (date, layer, moment) => {
      if (!v.site?.scenes?.some((pass) => pass.date === date)) return;
      pauseAllPlayback();
      if (sel.catalogOpen) returnToStudy();
      sel.setInspection(null);
      sel.setKeepDate(true);
      // The story buttons switch the visible image. The date editor and
      // explicit chart moments still change the comparison itself.
      const hero = v.storyDetail?.saw?.moments?.[v.storyDetail.hero_moment ?? 0];
      if (hero && moment?.stat === "change" && moment.start === hero.start && moment.end === hero.end) {
        const applied = sel.siteBefore ?? ws.images.comparison?.from;
        if (!applied) {
          selectMoment(moment);
          selectAnalysisDate(moment.end);
          if (layer) sel.setSiteLayer(layer);
        }
        sel.setPreviewDate(date === (applied ? v.shownDate : moment.end) ? null : date);
        layout.scrollToMap();
        return;
      }
      selectMoment(moment);
      selectAnalysisDate(date);
      if (layer) sel.setSiteLayer(layer);
      layout.scrollToMap();
    },
    // A place's story asks to compare two of its images (or show their change map).
    onCompareImages: v.landSite ? (from, date, layer = "change") => {
      const before = v.landSite.passes.find((p) => p.date === from);
      if (!before || !v.landSite.passes.some((p) => p.date === date)) return;
      sel.setLandDates({ from, to: date });
      sel.setLandLayer(layer === "change" && !before.hh_url ? "hh" : layer);
      layout.scrollToMap();
    } : null,
  };
}

/** Add the working map settings to the snapshot made from the data. */
function configureDraft(ws, draft, report) {
  if (!draft) return null;
  const { view, evidence } = draft;
  const { ui, sel, v, catalog } = ws;
  if (ui.mode === "investigate") view.mode = "investigate";
  view.mapView = ws.globeShown ? "3d" : "2d";
  view.opacity = ui.overlayOpacity;
  view.evidenceOpen = sel.evidenceOpen;
  if (v.site) {
    view.product = v.site.product;
    if (v.site.product === "GUNW") view.layerLabel = "Line-of-sight displacement";
    const story = v.activeStory && storyPair(v.storyDetail, v.shownDate);
    const from = report?.view.from ?? sel.siteBefore ?? ws.images.comparison?.from ?? (story?.to === v.shownDate ? story?.from : null);
    if (from) {
      view.from = evidence.start = from;
      view.to = evidence.end = view.date;
      const activePair = !report || (from === ws.draft?.view.from && view.to === ws.draft?.view.to && view.layer === ws.draft?.view.layer);
      if (activePair && !sel.catalogOpen && v.displayScene && v.displayScene.date !== view.to) view.previewDate = v.displayScene.date;
    }
  }
  if (v.landSite) {
    view.product = "GCOV";
    view.removeShift = sel.landShift;
    const pass = ws.land.passes.find((p) => p.date === view.to);
    Object.assign(evidence, { coverage: pass?.valid_pct, mode: pass?.polarizations, quality: pass?.quality });
  }
  if (view.from) {
    const reference = (v.site?.scenes ?? v.landSite?.passes)?.find((pass) => pass.date === view.from);
    if (reference) evidence.reference = [
      reference.date, reference.mode ?? reference.polarizations, reference.quality,
      reference.valid_pct != null && `${reference.valid_pct}% valid`, reference.granule_id,
    ].filter(Boolean).join(" · ");
  }
  if (v.aoi) {
    view.drawn = Boolean(v.aoi.drawn);
    view.clipped = Boolean(v.aoi.clipped);
  }
  if (!report && catalog.target && catalog.results.query) {
    const { product, start, end } = catalog.results.query;
    const { mode, layer, day } = catalog.view;
    view.catalog = { product, start, end, mode, layer, date: day?.date ?? catalog.ui.date, granuleId: catalog.ui.granuleId };
    if (v.aoi) {
      view.product = product;
      evidence.start = start;
      evidence.end = end;
      evidence.granule = catalog.ui.granuleId;
    }
  }
  if (v.profileLine) {
    const { from, to, motion, frame, correction, display } = sel.profileView ?? {};
    Object.assign(view, { product: "GUNW", from, to, motion });
    Object.assign(evidence, { start: from, end: to, frame, correction });
    if (display) {
      evidence.label = motion === "los" ? "Median line-of-sight change" : "Median height change assuming vertical motion";
      evidence.display = display;
    }
  }
  if (sel.camera?.length === (ws.globeShown ? 6 : 3)) view.camera = sel.camera;
  addPairEvidence(ws, draft, report);
  return draft;
}

/** The drafts saved to My findings, from what is shown (drafts.js builds them). */
function draftActions(ws) {
  const { data, sel, v } = ws;
  const changeType = () => data.changeTypeOf(v.site?.change_type);
  const placeStory = () => v.landSite && data.storyIndex.get(v.landSite.slug);
  // A curated story's moment (from its panel, its chart or the tour).
  const momentDraft = (storyTitle, moment, index) =>
    buildMomentDraft({ site: v.site, changeType: changeType(), siteLayer: sel.siteLayer, storyTitle, moment, index });
  // A gallery place's story or view: the two dates its change map compares.
  const placeDraft = (kind) =>
    buildPlaceDraft({ place: v.landSite, kind, layer: ws.land.layer, dates: ws.land.compared, story: placeStory() });
  // Use the same evidence builder for both surfaces, with an explicit
  // date pair and layer when sharing a report before applying it.
  const viewDraft = (report) => configureDraft(ws, buildViewDraft({
    place: v.landSite,
    placeLayer: report?.view.layer ?? ws.land.layer,
    placeDates: report?.view ?? ws.land.compared,
    placeStory: placeStory(),
    site: v.site,
    scene: report && v.site ? v.site.scenes.find((p) => p.date === report.view.to) : v.scene,
    changeType: changeType(),
    siteLayer: report?.view.layer ?? sel.siteLayer,
    siteHasStory: Boolean(v.site && data.storyIndex.has(v.site.slug)),
    profileLine: v.profileLine,
    aoi: v.aoi,
    areaSeries: ws.catalog.observation,
  }), report);
  return {
    momentDraft,
    placeDraft,
    viewDraft: () => viewDraft(),
    // A single-pass link opens in Investigate, where a curated pair
    // cannot supersede the requested image.
    imageDraft: (framing) => {
      const draft = buildViewDraft({ site: v.site, scene: v.displayScene, siteLayer: sel.siteLayer, changeType: changeType() });
      const { camera, mapView, opacity, basemap, product, evidenceOpen } = framing;
      Object.assign(draft.view, { camera, mapView, opacity, basemap, product, evidenceOpen });
      addPairEvidence(ws, draft);
      return draft;
    },
    shareResult: (report) => {
      const draft = viewDraft(report);
      if (draft) ws.ui.setShareDraft(captureFraming(ws, draft));
    },
    // A story's own moment (its "Save / share"), from the moment on the map.
    storyDraft: ({ story, moment, momentIndex }) =>
      (story.source === "site" ? moment && momentDraft(story.title, moment, momentIndex) : placeDraft("moment")),
  };
}

/** Saving a finding: open the dialog on a draft, save it, and the tour's save of the moment shown. */
function saveActions(ws, drafts) {
  const { data, sel, ui, notebook, v } = ws;
  const openSaveFor = (draft) => {
    if (!draft) return;
    sel.setShareOpen(false);
    ui.setSaveDraft(captureFraming(ws, draft));
  };
  return {
    openSaveFor,
    commitSave: (finding, { storyId, newStory }) => {
      const result = notebook.commitFinding(finding, { storyId, newStory });
      if (!result.id) return result;
      ui.setSaveDraft(null);
      ui.setSavedNote({ title: finding.title, persisted: result.persisted, warning: result.warning });
      return result;
    },
    // An evidence card's Save: its place may not be on the map yet, so build from the card itself.
    saveFindingCard: (ref, card) => {
      if (card.story.source === "site" && v.site?.slug === card.site.slug) {
        const m = { ...card.claim, focus: card.claim.focus ?? card.claim.end };
        openSaveFor(drafts.momentDraft(card.story.title, m, card.moment));
      } else if (v.landSite?.slug === card.site.slug) {
        openSaveFor(drafts.placeDraft("moment"));
      }
    },
    // Save the moment of the story on the map (the tour's notes step, when it
    // is entered without the menu): fetched like its panel does (cached).
    saveShownStoryMoment: async (signal) => {
      const slug = v.site?.slug ?? v.landSite?.slug;
      if (!slug || !data.storyIndex.has(slug)) return;
      const story = await data.queryClient.fetchQuery(storyQuery(slug)).catch(() => null);
      if (!story || signal.aborted) return;
      const moments = story.saw?.moments ?? [];
      const date = v.displayScene?.date ?? v.shownDate;
      const hero = moments[story.hero_moment ?? 0];
      const shown = hero && (hero.start === date || hero.end === date) ? hero
        : moments.find((m) => m.end === date) ?? moments.find((m) => date && date >= m.start && date <= m.end);
      const momentIndex = story.source === "site" ? shown?.index ?? story.hero_moment ?? 0 : null;
      openSaveFor(drafts.storyDraft({ story, moment: momentIndex == null ? null : moments[momentIndex], momentIndex }));
    },
  };
}

/** Every workspace action, for the layout, the URL, the tour and the panels. */
export function useWorkspaceActions(ws) {
  const layout = useLayoutActions(ws);
  const selection = selectionActions(ws, layout);
  const drafts = draftActions(ws);
  return {
    ...layout,
    ...selection,
    ...useStoryActions(ws, layout),
    ...dateActions(ws, layout),
    ...drafts,
    ...saveActions(ws, drafts),
    // Nothing selected, the Stories list, the whole world: where the workspace starts.
    goHome: () => {
      layout.resetView();
      layout.cancelDraw();
      ws.ui.setOpenFinding(null);
    },
    // The Tour button ends a running tour, or starts one. Shift-click starts
    // demo mode, for presenting (full screen, Space to move on).
    onTourClick: (e) => {
      if (ws.tour.touring) ws.tour.end();
      else if (e.shiftKey) {
        document.documentElement.requestFullscreen?.().catch(() => {});
        ws.tour.startDemo();
      } else ws.tour.start();
    },
  };
}
