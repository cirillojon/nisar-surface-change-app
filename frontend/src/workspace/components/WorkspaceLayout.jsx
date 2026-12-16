import { Suspense, lazy } from "react";
import { CHANGED_DB } from "../../services/landchange.js";

import ChangeMap from "../../components/ChangeMap.jsx";
import ErrorBoundary from "../../components/ErrorBoundary.jsx";
import ImpactChain from "../../components/ImpactChain.jsx";
import SaveFindingDialog from "../../components/SaveFindingDialog.jsx";
import SidebarResizer from "../../components/SidebarResizer.jsx";
import { CatalogContext } from "../../components/catalog/CatalogContext.js";
import DemoTour from "../../components/tour/DemoTour.jsx";
import Tour from "../../components/tour/Tour.jsx";
import { evidenceSubjectOf, moreSeriesOf } from "../workspaceView.js";
import DrawTools, { WorkspaceSearch } from "./DrawTools.jsx";
import InvestigationTools from "./InvestigationTools.jsx";
import MapHeader from "./MapHeader.jsx";
import { useMapLayers } from "../useMapLayers.js";
import MapLayerPanels from "./MapLayerPanels.jsx";
import ModeTabs from "./ModeTabs.jsx";
import ResearchBar from "../research/ResearchBar.jsx";
import PanelLists from "./PanelLists.jsx";
import SaveToast from "./SaveToast.jsx";
import SelectionDetails from "./SelectionDetails.jsx";
import TimelineDock from "./TimelineDock.jsx";
import { defaultPair, storyPair } from "../research/measure.js";
import StoryPresentation from "./StoryPresentation.jsx";
import MapUtilities from "./MapUtilities.jsx";
import MapStatus from "./MapStatus.jsx";
import "./map-tools.css";
import "./workspace-shell.css";

// The layout of the map workspace, drawn from `ws` (workspace/useWorkspace.js):
// its state, what it shows, and what it does.

const ignore = () => {};

// CesiumJS is large: the globe loads only when someone switches to 3D.
const GlobeMap = lazy(() => import("../../components/GlobeMap.jsx"));

/** Each tab's list (stories, an evidence card, places, My findings). */
function ListPanel({ ws }) {
  const { act, data, ui, v, notebook } = ws;
  const { openFinding } = ui;
  return (
    <PanelLists
      mode={ui.mode}
      view={v.view}
      stories={data.stories}
      story={v.story}
      onSelectStory={act.selectStory}
      storyList={ui.storyList}
      onStoryListChange={ui.setStoryList}
      openFinding={openFinding}
      onCloseFinding={() => ui.setOpenFinding(null)}
      onChangeFindingMoment={(moment) => ui.setOpenFinding({ ...openFinding, moment })}
      findingSaved={openFinding ? notebook.isSaved(openFinding) : false}
      onSaveFinding={act.saveFindingCard}
      onShowFindingOnMap={act.showFindingOnMap}
      loading={data.loading}
      sites={data.sites}
      changeTypes={data.changeTypes}
      selectedSiteId={v.selectedSiteId}
      onSelectSite={act.selectSite}
      landSites={data.landChange?.sites}
      landSlug={v.landSlug}
      onSelectLand={act.selectLandChange}
      notebook={notebook}
      onShowSaved={act.showSavedFinding}
      onOpenEvidence={(f) => act.openFindingCard({ slug: f.source.slug, moment: f.source.moment, title: f.title })}
    />
  );
}

/** The selection's own panel (a story, a place's details), with the catalog search it may hold. */
function DetailsPanel({ ws }) {
  const { act, data, sel, ui, v, siteQuery, land } = ws;
  return (
    <CatalogContext.Provider value={ws.catalog}>
      <SelectionDetails
        onBack={act.backToList}
        changeTypeOf={data.changeTypeOf}
        landSite={v.landSite}
        landLayer={sel.landLayer}
        onLandLayerChange={sel.setLandLayer}
        profileLine={v.profileLine}
        profileView={sel.profileView}
        onProfileViewChange={sel.setProfileView}
        site={v.site}
        selectedDate={v.displayScene?.date ?? v.shownDate ?? undefined}
        onSceneIndexChange={sel.setSceneIndex}
        catalogOpen={sel.catalogOpen}
        onCatalogToggle={act.toggleCatalog}
        granuleProps={{
          products: data.products,
          onBack: act.backToList,
          overlayOpacity: ui.overlayOpacity,
          onOverlayOpacityChange: ui.setOverlayOpacity,
          timelineHost: ui.timelineHost,
        }}
        selectedSiteId={v.selectedSiteId}
        pendingSite={v.pendingSite}
        siteError={v.siteError}
        onRetrySite={siteQuery.retry}
        backLabel={ui.mode === "stories" && v.story ? "← All stories" : "← All places"}
        tourPlace={v.tourPlace}
        aoi={v.aoi}
        aoiImagery={v.aoiImagery}
        changeTypes={data.changeTypes}
        activeStory={v.activeStory}
        onStorySelectDate={act.onStorySelectDate}
        activeChangePair={v.site && !ws.map.catalogOnMap ? ws.draft?.view : sel.landLayer === "change" ? land.compared : null}
        onCompareImages={act.onCompareImages}
        onOpenFinding={act.openFindingCard}
        onSaveStory={(ctx) => act.openSaveFor(act.storyDraft(ctx))}
        shareOpen={sel.shareOpen}
        onShareToggle={() => sel.setShareOpen((open) => !open)}
      />
    </CatalogContext.Provider>
  );
}

/** The sidebar: its tabs, each tab's list, and the selection's panel (kept mounted, so a search or a profile isn't run again). */
function WorkspaceSidebar({ ws, docked }) {
  const { ui, v, refs, tour } = ws;
  return (
    <aside className="sidebar" aria-label="Workspace sidebar" hidden={tour.demo && !tour.demoView.panel}>
      <SidebarResizer />
      <div className="side-tools" ref={ui.setSideHost} />
      <div
        id="workspace-panel"
        className="sidebar-panel"
        role="tabpanel"
        aria-labelledby={`mode-${ui.mode}`}
        ref={refs.sidebarRef}
        hidden={!ui.panelOpen || docked}
      >
        {!tour.demo && !tour.touring && <ResearchBar ws={ws} />}
        <div id="panel-list" className="sidebar-scroll" hidden={v.showDetails}>
          <ListPanel ws={ws} />
        </div>
        <div id="selection-details" className="sidebar-scroll" hidden={!v.showDetails}>
          <DetailsPanel ws={ws} />
        </div>
      </div>
    </aside>
  );
}

/** What NISAR measured at the site or area, with related series, beside the map. */
function Evidence({ ws, subject }) {
  const { act, data, sel, ui, v, catalog, tour, map } = ws;
  const { area } = subject;
  const observation = catalog.observation;
  const touring = tour.touring;
  return (
    <ImpactChain
      key={subject.key}
      siteId={subject.siteId}
      area={area}
      areaObservation={observation}
      passDates={observation?.dates ?? v.site?.scenes?.map((pass) => pass.date)}
      selectedDate={area ? observation?.date : v.displayScene?.date}
      passQuality={area ? null : v.displayScene?.quality}
      onPreviewDate={area || touring ? undefined : act.previewChartDate}
      compactContext={!area && !touring}
      sideHost={ui.compact && !area && !touring ? ui.sideHost : null}
      onReturnToStudy={map.catalogOnMap ? act.returnToStudy : null}
      onSelectDate={act.selectAnalysisDate}
      onSelectMoment={area ? undefined : act.selectMoment}
      onSelectLayer={ws.images.siteLayers ? sel.setSiteLayer : null}
      onSaveMoment={area || touring ? null : (m) => act.openSaveFor(act.momentDraft(v.story?.title ?? v.site?.name, m, m.index))}
      keepDate={sel.keepDate}
      momentHost={ui.momentHost}
      showMomentPopup={touring && !tour.demo && !ui.drawing && !map.catalogOnMap}
      moreSeries={area ? null : moreSeriesOf(v.site, data.changeTypeOf)}
      open={touring || sel.evidenceOpen}
      onOpenChange={touring ? undefined : sel.setEvidenceOpen}
    />
  );
}

/**
 * The map: markers, the selection's image and outlines, the catalog's images,
 * drawing. The 2D map (Leaflet) or the 3D globe (CesiumJS) shows them, and
 * both draw areas and lines; the tour and the demo use the 2D map.
 */
function WorkspaceMap({ ws, layers }) {
  const { act, data, ui, v, map, tour, refs } = ws;
  const { touring } = tour;
  const extras = !touring && !tour.demo;
  const shared = {
    sites: data.sites,
    changeTypes: data.changeTypes,
    selectedSiteId: v.selectedSiteId,
    places: v.galleryPlaces,
    selectedPlace: v.landSlug,
    focusBbox: map.focusBbox,
    camera: ws.sel.camera,
    onCamera: ws.sel.setCamera,
    cameraRef: refs.cameraRef,
    focusObstructionRef: refs.evidenceRef,
    sceneOverlay: map.sceneOverlay,
    footprintOverlay: map.footprintOverlay,
    referencePoint: v.site?.reference ?? null,
    regionLayers: map.regionLayers,
    studyLayers: map.studyLayers,
    showFocusOutline: map.showFocusOutline,
    focusMaxZoom: map.focusMaxZoom,
    onSelectSite: touring || ui.measuring ? ignore : act.selectSiteOnMap,
    onSelectPlace: touring || ui.measuring ? ignore : act.selectPlaceOnMap,
    onMapClick: touring || ui.measuring || ui.mode !== "investigate" ? ignore : act.selectPoint,
    fitKey: touring ? tour.refit : ui.fitKey,
    homeKey: ui.homeKey,
    heatmap: extras && layers.open.coverage ? layers.heatmap : null,
    orbit: extras && layers.open.orbit ? layers.orbit : null,
    onPointerMove: extras && layers.open.coverage ? layers.onPointerMove : null,
  };
  if (ws.globeShown) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<div className="map-loading" aria-hidden="true">Loading the globe…</div>}>
          <GlobeMap
            {...shared}
            namesShown={ui.namesShown}
            statusHost={ui.statusHost}
            onFit={map.focusBbox ? act.fitSelection : null}
            drawing={ui.drawing}
            drawHost={ui.drawHost}
            onDrawArea={act.selectArea}
            onDrawLine={act.selectLine}
            onCancelDraw={act.stopDraw}
            onUnavailable={act.globeUnavailable}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary>
      <ChangeMap
        {...shared}
        basemap={ui.basemap}
        review={extras && !ui.drawing && !ui.measuring && !map.catalogOnMap ? ws : null}
        tourMarks={touring ? tour.marks : null}
        onDrawArea={act.selectArea}
        onDrawLine={act.selectLine}
        finishLineWhen={touring ? (line) => line.length >= 2 : null}
        locked={touring}
        drawHint={touring && ui.drawing === "line" ? "Click the yellow A, then the yellow B." : null}
        drawHost={ui.drawHost}
        drawing={ui.drawing}
        onCancelDraw={act.stopDraw}
      >
        {extras && <MapUtilities ws={ws} />}
      </ChangeMap>
    </ErrorBoundary>
  );
}

/** The dock under the map: time, layer and opacity for whatever is on it. */
function WorkspaceDock({ ws }) {
  const { data, sel, ui, v, map, tour, land, images } = ws;
  return (
    <TimelineDock
      hostRef={ui.setTimelineHost}
      globeShown={ws.globeShown}
      layersHost={ui.layersHost}
      guided={tour.touring || tour.demo}
      displayDate={v.displayScene?.date}
      inert={Boolean(ui.drawing || ui.measuring)}
      opacity={ui.overlayOpacity}
      onOpacityChange={ui.setOverlayOpacity}
      colorLegend={data.backscatterLegend}
      land={land}
      inspection={sel.inspection}
      onShowCounted={v.landSite && !ws.globeShown && !ui.drawing && !ui.measuring && !map.catalogOnMap && !tour.touring && !tour.demo
        ? () => {
          const opening = sel.inspection?.mode !== "counted";
          sel.setInspection(opening ? { mode: "counted" } : null);
          if (opening && ws.act.narrow()) ws.refs.mapFrameRef.current?.scrollIntoView?.({ block: "start" });
        } : null}
      comparison={v.landSite ? sel.comparison : images.comparison}
      landKey={v.tourPlace ? `tour-${v.aoi.imagery}` : v.landSite?.slug}
      onLandLayerChange={sel.setLandLayer}
      onLandShiftChange={sel.setLandShift}
      guideDates={tour.touring ? tour.guide : null}
      site={v.site}
      catalogOnMap={map.catalogOnMap}
      sceneIndex={v.sceneIndex}
      beforeIndex={sel.siteBefore ? Math.max(0, v.site?.scenes?.findIndex((p) => p.date === sel.siteBefore) ?? 0) : images.comparison?.before}
      suggestedBefore={v.site && defaultPair(ws).from}
      storyPair={v.activeStory && v.storyDetail ? storyPair(v.storyDetail, v.shownDate) : null}
      originalPair={v.activeStory && v.storyDetail ? storyPair(v.storyDetail) : null}
      onPreviewDate={ws.act.previewPass}
      onRestoreDates={({ from, to }) => {
        sel.setComparison(null);
        sel.setSiteBefore(from);
        ws.act.selectAnalysisDate(to);
      }}
      onBeforeChange={(index) => sel.setSiteBefore(v.site.scenes[index]?.date ?? null)}
      onComparisonToggle={(open, index) => {
        // When the end is edited, keep the reference that was on screen.
        const date = v.site.scenes[index]?.date;
        if (open && index !== v.sceneIndex && images.comparison?.from !== date) sel.setSiteBefore(date ?? null);
      }}
      onClearComparison={() => {
        sel.setComparison(null);
        sel.setSiteBefore(null);
      }}
      onSceneIndexChange={sel.setSceneIndex}
      siteLegend={map.siteLegend}
      siteLayers={images.siteLayers}
      siteLayer={sel.siteLayer}
      onSiteLayerChange={sel.setSiteLayer}
      mapSiteUrl={images.mapSiteUrl}
    />
  );
}

/** The map pane: the map with its drawing tools and evidence card over it, and the dock under it. */
function MapPane({ ws }) {
  const { act, data, ui, v, refs, tour } = ws;
  const layers = useMapLayers();
  const subject = evidenceSubjectOf({ v, catalog: ws.catalog });
  const evidence = subject && <Evidence ws={ws} subject={subject} />;
  return (
    <main className="workspace" aria-labelledby="map-title" ref={refs.workspaceRef} inert={Boolean(ws.notebook.presentation)}>
      <section className="map-pane" aria-labelledby="map-title">
        <div className="map-stage">
          {data.error && <p className="workspace-status error" role="alert">{data.error}</p>}
          <div className="map-frame" aria-label="NISAR map" ref={refs.mapFrameRef}>
            <div className="map-canvas">
              <WorkspaceMap ws={ws} layers={layers} />
              <div className="map-tool-anchor" ref={ui.setMapToolsHost} />
              {!tour.touring && !tour.demo && <MapLayerPanels layers={layers} globe={ws.globeShown} />}
              {tour.touring && <div className="draw-host" ref={ui.setDrawHost} />}
              <div className="moment-host" ref={ui.setMomentHost} />
              {!ui.measuring && !tour.demo && ui.mode === "investigate" && (
                <DrawTools
                  drawing={ui.drawing}
                  onToggle={act.toggleDraw}
                  canClear={Boolean(v.aoi || v.profileLine)}
                  onClear={act.clearDrawing}
                  areaButtonRef={refs.drawButtonRef}
                  lineButtonRef={refs.lineButtonRef}
                />
              )}
              {!tour.demo && evidence && (
                <div className="map-evidence" ref={refs.evidenceRef} hidden={Boolean(ui.drawing || ui.measuring || ui.focused || ws.sel.inspection)} data-tour-active={tour.touring}>
                  {evidence}
                </div>
              )}
            </div>
            {!tour.touring && <div className="task-panel" ref={ui.setDrawHost} />}
            <WorkspaceDock ws={ws} />
            {!tour.demo && !tour.touring && <MapStatus ws={ws} layers={layers} />}
          </div>
        </div>
        {tour.demo && evidence}
      </section>
    </main>
  );
}

/** Over everything: the save dialog, the note after a save, and the tour or demo mode. */
function WorkspaceOverlays({ ws }) {
  const { act, ui, v, tour, notebook, land } = ws;
  const { touring, demo } = tour;
  const drawn = { drawing: ui.drawing, aoiDrawn: Boolean(v.aoi?.drawn), profileLine: Boolean(v.profileLine) };
  return (
    <>
      <StoryPresentation ws={ws} />
      {ui.saveDraft && (
        <SaveFindingDialog
          key={ui.saveDraft.title}
          draft={ui.saveDraft}
          status={notebook.status}
          stories={notebook.stories}
          onSave={act.commitSave}
          onCancel={() => ui.setSaveDraft(null)}
        />
      )}
      {ui.savedNote && !ws.notebook.presentation && (
        <SaveToast title={ui.savedNote} onOpen={ui.mode !== "mine" && !touring ? () => act.switchMode("mine") : null} />
      )}
      {touring && demo && <DemoTour state={drawn} actions={tour.actions} onEnd={tour.endDemo} />}
      {touring && !demo && (
        <Tour
          state={{
            ...drawn,
            saveOpen: Boolean(ui.saveDraft),
            savedCount: notebook.findings.length,
            snapped: tour.snapped,
            landDate: v.landSite ? land.compared.to : null,
          }}
          actions={tour.actions}
          onEnd={tour.end}
        />
      )}
    </>
  );
}

/** The header over the map: the selection's title, its story's question, and the panel, Save view and Tour buttons. */
function WorkspaceHeader({ ws, siteMenu, docked }) {
  const { act, ui, v, refs, tour } = ws;
  const { evidence, view } = ws.draft ?? {};
  const passes = v.site?.scenes ?? v.landSite?.passes;
  const firstQuality = view?.from && passes?.find((pass) => pass.date === view.from)?.quality;
  const dates = view?.from && view.to ? view.from + " → " + view.to : view?.date;
  const metric = view?.place && view.layer === "change" ? `HH change > ${CHANGED_DB} dB` : evidence?.label;
  const pairQuality = firstQuality && view?.to
    ? `${view.from} ${firstQuality} · ${view.to} ${evidence?.quality ?? "quality unknown"}`
    : evidence?.quality;
  return (
    <MapHeader
      siteMenu={siteMenu}
      modes={!tour.demo && !tour.touring && !ws.notebook.presentation && (
        <ModeTabs mode={ui.mode} findingsCount={ws.notebook.findings.length} onSwitch={(mode) => {
          if (docked) ws.sel.setEvidenceOpen(false);
          act.switchMode(mode);
        }} onReselect={() => {
          if (docked) ws.sel.setEvidenceOpen(false);
          if (!ui.panelOpen) ui.setPanelOpen(true);
        }} />
      )}
      search={!tour.touring && !tour.demo && <WorkspaceSearch ws={ws} />}
      title={v.title}
      question={ui.focused
        ? [!firstQuality && dates, metric, evidence?.display, pairQuality].filter(Boolean).join(" · ")
        : v.activeStory && !ui.panelOpen && !docked ? v.activeStory.question : null}
      titleRef={refs.mapTitleRef}
      panelButtonRef={refs.panelButtonRef}
      tourButtonRef={tour.buttonRef}
      panelOpen={ui.panelOpen && !docked}
      showPanelLabel={v.showPanelLabel}
      onTogglePanel={docked ? () => {
        ws.sel.setEvidenceOpen(false);
        ui.setPanelOpen(true);
      } : act.togglePanel}
      canSaveView={Boolean(ws.draft) && !ui.drawing}
      onSaveView={() => act.openSaveFor(ws.draft)}
      investigationTools={!tour.touring && !tour.demo && <InvestigationTools ws={ws} />}
      touring={tour.touring}
      onTourClick={act.onTourClick}
    />
  );
}

/** The workspace: the header, the sidebar and the map; in demo mode, only what the step shows. */
export default function WorkspaceLayout({ ws, siteMenu }) {
  const { ui, v, tour } = ws;
  const { demo, demoView } = tour;
  const docked = ui.compact && ws.sel.evidenceOpen && !demo && !tour.touring && !ws.notebook.presentation
    && !ui.focused && !ui.drawing && !ui.measuring && !ws.sel.inspection && Boolean(v.site || v.pendingSite);
  const focusTools = () => {
    const frame = ws.refs.mapFrameRef.current;
    const tool = frame.querySelector(".ir-split input, .ir-tools button") ??
      frame.querySelector(".leaflet-control-zoom-in, .map-status button");
    tool?.focus();
  };
  return (
    <div
      className="app-shell"
      data-map-focus={ui.focused || undefined}
      data-workspace={!demo && !ws.notebook.presentation || undefined}
      data-drawing={ui.drawing || undefined}
      data-measuring={ui.measuring || undefined}
      data-demo={demo ? "" : undefined}
      data-demo-panel={demo && demoView.panel ? "" : undefined}
      data-demo-chain={demo && demoView.chain ? "" : undefined}
    >
      <div className="app-body" data-sidebar-open={demo ? demoView.panel : ui.panelOpen || docked} data-record-open={docked || undefined} data-map-selection={Boolean(v.title)} data-mode={ui.mode}>
        {!demo && !tour.touring && !ui.drawing && !ui.measuring && !ws.notebook.presentation &&
          <button type="button" className="pf-skip btn" onClick={focusTools}>Skip to map tools</button>}
        <WorkspaceHeader ws={ws} siteMenu={siteMenu} docked={docked} />
        <WorkspaceSidebar ws={ws} docked={docked} />
        <MapPane ws={ws} />
      </div>
      <WorkspaceOverlays ws={ws} />
    </div>
  );
}
