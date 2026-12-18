import { Icon } from "../../platform/icons.jsx";
import { Bookmark, PanelLeftClose, PanelLeftOpen } from "lucide-react";

/**
 * The bar above the map: the selection's title (the map's accessible name),
 * a story's question while its panel is closed, and the panel, Save view
 * and Tour buttons. The refs let the workspace move focus back here.
 */
export default function MapHeader({
  siteMenu,
  inert,
  modes,
  search,
  title,
  question,
  titleRef,
  panelButtonRef,
  tourButtonRef,
  panelOpen,
  showPanelLabel,
  hidePanelLabel = "Hide panel",
  onTogglePanel,
  canSaveView,
  onSaveView,
  investigationTools,
  touring,
  onTourClick,
}) {
  return (
    <section className="map-header" aria-label="Map controls" inert={inert}>
      {siteMenu}
      {modes}
      {search}
      <div className="map-heading">
        <h1
          id="map-title"
          ref={titleRef}
          tabIndex={-1}
          className={title ? undefined : "visually-hidden"}
          title={title ?? undefined}
        >
          {title ?? "NISAR map"}
        </h1>
        {/* With the story panel closed, its question stays with the map. */}
        {question && <p title={question}>{question}</p>}
      </div>
      <div className="map-actions">
        <button
          type="button"
          ref={panelButtonRef}
          className="btn btn-secondary map-action panel-action"
          aria-label={panelOpen ? hidePanelLabel : showPanelLabel}
          title={panelOpen ? hidePanelLabel : showPanelLabel}
          aria-controls="workspace-panel"
          aria-expanded={panelOpen}
          onClick={onTogglePanel}
        >
          {panelOpen ? <PanelLeftClose size={17} aria-hidden="true" /> : <PanelLeftOpen size={17} aria-hidden="true" />}
          <span className="panel-action-full">{panelOpen ? hidePanelLabel : showPanelLabel}</span>
          <span className="panel-action-short" aria-hidden="true">{panelOpen ? "Hide" : showPanelLabel.replace(/^Show /, "")}</span>
        </button>
        {/* Save what is on the map: a place on a date and layer, a drawn area or line. */}
        {canSaveView && (
          <button
            type="button"
            className="btn btn-secondary map-action"
            data-tour="save-view"
            aria-label="Save view"
            title="Save this map view and your notes in My findings on this device"
            onClick={onSaveView}
          >
            <Bookmark size={16} aria-hidden="true" /><span>Save view</span>
          </button>
        )}
        {investigationTools}
        {onTourClick && <button
          type="button"
          ref={tourButtonRef}
          className="btn btn-secondary map-action tour-button"
          title={touring ? "End the guided tour" : "Take the guided tour (about 3 minutes)"}
          aria-label={touring ? "End tour" : "Tour"}
          onClick={onTourClick}
        >
          <Icon name="compass" size={16} strokeWidth={2} />
          <span className="map-action-label">{touring ? "End tour" : "Tour"}</span>
        </button>}
      </div>
    </section>
  );
}
