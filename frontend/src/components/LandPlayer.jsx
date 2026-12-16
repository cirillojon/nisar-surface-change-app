import { imageLayerOptions, layerLegend, LAYERS } from "../services/layers.js";
import { CHANGED_DB } from "../services/landchange.js";
import ChangeKey from "./land/ChangeKey.jsx";
import ScenePlayer, { PassDates } from "./ScenePlayer.jsx";

function changeFigure(result) {
  if (!result) return "Building the change map…";
  if (result.error) return result.error;
  if (!result.land) return "No eligible pixels to compare.";
  return `${Number(result.changedPct.toFixed(2))}% of ${result.land.toLocaleString()} eligible pixels beyond ±${CHANGED_DB} dB`;
}

/** The tour's marked dates, as positions on the bar (dates the place doesn't have are left out). */
function guideMarks(guideDates, dates) {
  if (!guideDates) return undefined;
  const indexOf = new Map(dates.map((d, i) => [d, i]));
  return guideDates.filter((d) => indexOf.has(d)).map((d) => ({ index: indexOf.get(d), label: d }));
}

/** Layers the place can show: color (if any pass has HV), HH, HV (if every pass does), and the change map. */
function layersOf(player) {
  const { everyHv, hvPasses, passes, from } = player;
  return [
    ...imageLayerOptions({ hh: true, hv: everyHv }).map((l) =>
      l.id === "color" && hvPasses === 0 ? { ...l, disabled: true, reason: "no HV data" } : l),
    { id: "change", label: "Change map", disabled: !passes[from]?.hh_url, reason: "no HH layer" },
  ];
}

/** The number, dates and correction must all describe the same rendered grid. */
function ChangeNote({ player, onShowCounted, inspection }) {
  const { passes, from, to, change, removeShift } = player;
  const { result, pending } = change;
  const count = !pending && result?.land ? result.brighter + result.darker : 0;
  const inspecting = inspection?.mode === "counted" || inspection?.mode === "change";
  return (
    <>
      <strong className="change-figure">
        {from === to ? "Choose two different dates to compare" : changeFigure(pending ? null : result)}
      </strong>
      <PassDates first={passes[from]} last={passes[to]} displayDate={inspection?.mode === "before" ? passes[from].date : null} />
      {!pending && result?.land > 0 && from !== to && (
        <span className="pass-correction">
          <span className="muted">{removeShift
            ? `Shift removed ${result.shift > 0 ? "+" : ""}${result.shift.toFixed(2)} dB`
            : "No shift removed"}</span>
          {onShowCounted && count > 0 && (
            <button type="button" className="btn btn-secondary btn-small show-counted"
              data-inspecting={inspecting || undefined} tabIndex={inspecting ? -1 : undefined} onClick={onShowCounted}>
              Show {count.toLocaleString()} counted {count === 1 ? "pixel" : "pixels"}
            </button>
          )}
        </span>
      )}
    </>
  );
}

/**
 * A land-change place's passes, in the dock under the map: play or scrub
 * through the dates, pick a layer, and compare two dates as images or as a
 * change map computed in the browser. `player` is the workspace's view of
 * the place (components/land/useLandPlayer.js), which also puts its image on
 * the map; it lives in the dock, not in the side panel, so the dates, layer
 * and playback carry over when the panel changes.
 */
export default function LandPlayer({ player, opacity, onOpacityChange, onLayerChange, onRemoveShiftChange, colorLegend,
  guideDates = null, comparison = null, inspection = null, onShowCounted, layersHost, guided }) {
  const { site, passes, dates, from, to, layer, changing, everyHv, mapUrl, maps, removeShift } = player;
  const scenes = passes;
  const viewed = scenes[inspection?.mode === "before" ? from : to];
  const event = site.event;
  const dateLabel = event ? (s) => (s.date >= event.date ? " (after)" : " (before)") : null;
  let note = null;
  if (changing) note = <ChangeNote player={player} onShowCounted={onShowCounted} inspection={inspection} />;
  else if (layer === "color" && !everyHv) note = "Gray frames are passes where only HH was collected.";

  return (
    <ScenePlayer
      scenes={scenes}
      index={to}
      onIndexChange={player.setTo}
      before={from}
      onBeforeChange={player.setFrom}
      comparison={comparison}
      layersHost={layersHost}
      result={guided ? null : (
        <div className="pass-result" role="group" aria-label={changing ? "Map comparison" : "Map image"}>
          {changing ? note : <>
            {inspection?.mode === "swipe" && from !== to
              ? <PassDates first={scenes[from]} last={scenes[to]} />
              : <><strong>{viewed.date}</strong><span className="muted">{viewed.quality}</span></>}
            <span className="muted">{LAYERS[layer]?.label}{note && <> · <span>{note}</span></>}</span>
          </>}
        </div>
      )}
      opacity={opacity}
      onOpacityChange={onOpacityChange}
      product="GCOV"
      title={`${site.name}: NISAR images over time`}
      legend={changing ? <ChangeKey /> : layerLegend(layer, colorLegend).text}
      ramp={changing ? null : layerLegend(layer).ramp}
      legendExtra={changing && (
        <label className="small change-shift">
          <input type="checkbox" checked={removeShift} onChange={(e) => onRemoveShiftChange(e.target.checked)} />
          Remove the area-wide shift (season, moisture, snow)
        </label>
      )}
      layers={layersOf(player)}
      layer={layer}
      onLayerChange={onLayerChange}
      imageUrl={mapUrl}
      ready={changing ? (i) => maps.get(passes[from], passes[i], removeShift) : null}
      loopFrom={changing && from < passes.length - 1 ? from + 1 : 0}
      note={guided ? note : null}
      dateLabel={dateLabel}
      guide={guideMarks(guideDates, dates)}
      docked
    />
  );
}
