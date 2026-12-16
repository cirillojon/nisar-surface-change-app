import { Icon } from "../../platform/icons.jsx";
import PlaceSearch from "./PlaceSearch.jsx";

export function WorkspaceSearch({ ws }) {
  const select = (place) => {
    if (place.finding) ws.act.showSavedFinding(place.finding);
    else if (Array.isArray(place.site?.passes)) ws.act.selectPlaceOnMap(place.site.slug);
    else if (place.site) ws.act.selectSiteOnMap(place.site.id);
    else ws.act.selectPlace(place);
  };
  return <PlaceSearch data={ws.data} findings={ws.notebook.findings} onPick={select} />;
}

export default function DrawTools({ drawing, onToggle, canClear, onClear, areaButtonRef, lineButtonRef }) {
  return (
    <div className="map-draw-tools">
      <div className="map-draw-buttons" role="group" aria-label="Drawing tools">
      <button
        type="button"
        ref={areaButtonRef}
        data-tour="draw-area"
        className="btn map-action draw-action"
        aria-label="Draw area"
        title="Draw area"
        aria-pressed={drawing === "area"}
        aria-describedby={drawing === "area" ? "draw-instructions" : undefined}
        onClick={() => onToggle("area")}
      >
        <Icon name="drawArea" size={16} strokeWidth={2} />
        <span className="map-action-label">Draw area</span>
      </button>
      <button
        type="button"
        ref={lineButtonRef}
        data-tour="draw-line"
        className="btn map-action draw-action"
        aria-label="Draw line"
        aria-pressed={drawing === "line"}
        aria-describedby={drawing === "line" ? "draw-instructions" : undefined}
        title="Draw a line to see a height profile over time"
        onClick={() => onToggle("line")}
      >
        <Icon name="drawLine" size={16} strokeWidth={2} />
        <span className="map-action-label">Draw line</span>
      </button>
      {canClear && (
        <button type="button" className="btn map-action" title="Remove what you drew from the map" onClick={onClear}>
          Clear
        </button>
      )}
      </div>
    </div>
  );
}
