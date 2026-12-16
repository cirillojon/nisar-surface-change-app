import { pauseAllPlayback } from "../../services/usePlayback.js";
import LandPlayer from "../../components/LandPlayer.jsx";
import ScenePlayer, { PassDates } from "../../components/ScenePlayer.jsx";
import { measure, metrics, passReading, referenceNotes, selectedMetric } from "../research/measure.js";

const number = (value) => Number(value.toFixed(2)).toString().replace("-", "−");

/** Keep the applied result in sight when the image previews are closed. */
function PairSummary({ site, result, problem, displayDate, onPreviewDate }) {
  const { a, b, before, after, metric, delta, error } = result;
  if (!a || !b) return null;
  const [label, unit, changeUnit] = metrics[metric] ?? [];
  const reading = (value) => number(value) + (unit === "%" ? "" : " ") + unit;
  const extra = displayDate && displayDate !== a.date && displayDate !== b.date
    ? site.scenes.find((s) => s.date === displayDate) : null;
  const value = extra && passReading(site, metric, displayDate);
  const preview = extra && [Number.isFinite(value) && reading(value), extra.quality].filter(Boolean).join(" · ");
  const area = metric === "water_pct" && site.footprint?.pct_of_box;
  return (
    <div className="pass-result" aria-label="Map comparison" role="group">
      {error
        ? <span className="pass-caution" role="status">Visual comparison only · {problem || error}</span>
        : <strong>{label} · {delta > 0 ? "+" : ""}{number(delta)} {changeUnit}</strong>}
      <PassDates first={a} last={b} before={!error && reading(before)} after={!error && reading(after)} displayDate={displayDate} preview={preview}
        onPick={onPreviewDate && a.date !== b.date ? (date) => { pauseAllPlayback(); onPreviewDate(date); } : null} />
      {!error && Number.isFinite(area) && <span className="muted">{number(area)}% of the box imaged on all {site.footprint.passes ?? site.scenes.length} passes</span>}
    </div>
  );
}

/**
 * The dock under the map: time, layer and opacity for whatever is on it —
 * a gallery place (or the tour's Kīlauea imagery), or a study site's passes.
 * The workspace keeps it mounted while the tabs and the panel change, so a
 * time-lapse keeps its date, layer and playback. `hostRef` receives the
 * dock's element, where panels portal their own timelines.
 */
export default function TimelineDock({
  hostRef,
  layersHost,
  globeShown,
  guided,
  inert,
  opacity,
  onOpacityChange,
  colorLegend,
  comparison,
  inspection,
  onShowCounted,
  // A gallery place, or the tours' Kīlauea box played like one (useLandPlayer).
  land,
  landKey,
  onLandLayerChange,
  onLandShiftChange,
  guideDates,
  // A study site's passes (hidden while the catalog's images are on the map).
  site,
  catalogOnMap,
  sceneIndex,
  displayDate,
  onSceneIndexChange,
  beforeIndex,
  suggestedBefore,
  storyPair,
  originalPair,
  onPreviewDate,
  onRestoreDates,
  onBeforeChange,
  onComparisonToggle,
  onClearComparison,
  siteLegend,
  siteLayers,
  siteLayer,
  onSiteLayerChange,
  mapSiteUrl,
}) {
  let player = null;
  if (land.site) {
    player = (
      <LandPlayer
        key={landKey}
        player={land}
        layersHost={layersHost}
        guided={guided}
        comparison={comparison}
        inspection={inspection}
        onShowCounted={onShowCounted}
        opacity={opacity}
        onOpacityChange={onOpacityChange}
        onLayerChange={onLandLayerChange}
        onRemoveShiftChange={onLandShiftChange}
        guideDates={guideDates}
        colorLegend={colorLegend}
      />
    );
  } else if (site?.scenes?.length > 0 && !catalogOnMap) {
    const suggested = site.scenes.findIndex((s) => s.date === suggestedBefore);
    const metric = selectedMetric(site, siteLayer);
    const scene = site.scenes[sceneIndex] ?? site.scenes.at(-1);
    const end = scene.date;
    const notes = referenceNotes(site, end, metric);
    const start = beforeIndex != null ? site.scenes[beforeIndex]?.date : storyPair?.to === end ? storyPair?.from : null;
    const viewing = inspection ? (inspection.mode === "before" ? start : end) : displayDate;
    const preview = site.scenes.findIndex((s) => s.date === viewing);
    const restore = originalPair && (start !== originalPair.from || end !== originalPair.to)
      && [originalPair.from, originalPair.to].every((day) => site.scenes.some((s) => s.date === day));
    const summary = start
      ? <PairSummary site={site} result={measure(site, start, end, metric)} problem={notes.get(start)} displayDate={viewing}
        onPreviewDate={inspection ? null : onPreviewDate} />
      : <div className="pass-result">
        <strong>{scene.date}</strong>
        {scene.quality && <span className="muted">{scene.quality}</span>}
        <span className="muted">Pass {sceneIndex + 1} of {site.scenes.length}</span>
      </div>;
    player = (
      <ScenePlayer
        key={site.id}
        scenes={site.scenes}
        index={sceneIndex}
        before={beforeIndex ?? Math.max(0, start ? site.scenes.findIndex((s) => s.date === start) : suggested)}
        referenceNotes={notes}
        jumpNotes={start ? referenceNotes(site, start, metric) : notes}
        result={guided ? null : summary}
        previewIndex={!guided && start && preview >= 0 ? preview : null}
        onPreview={!guided && start && onPreviewDate ? (i) => onPreviewDate(site.scenes[i].date) : null}
        onRestore={!guided && restore ? () => onRestoreDates(originalPair) : null}
        dateAction={globeShown && (!start || start === end) ? "Choose dates" : "Edit dates"}
        distinctDates={!guided && site.scenes.length > 1}
        layersHost={layersHost}
        showFootprint={Boolean(site.footprint?.image_url && (site.story_metric === "water_pct" || siteLayer === "water"))}
        onBeforeChange={onBeforeChange}
        onComparisonToggle={onComparisonToggle}
        onClearComparison={beforeIndex != null ? onClearComparison : null}
        onIndexChange={onSceneIndexChange}
        comparison={comparison}
        opacity={opacity}
        onOpacityChange={onOpacityChange}
        product={site.product}
        imageRange={site.image_range}
        legend={siteLegend.text}
        ramp={siteLegend.ramp}
        layers={siteLayers}
        layer={siteLayer}
        onLayerChange={onSiteLayerChange}
        imageUrl={siteLayers ? mapSiteUrl : undefined}
        docked
      />
    );
  }

  return (
    <div className="map-timeline" ref={hostRef} inert={inert}>
      {player}
    </div>
  );
}
