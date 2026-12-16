import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays } from "lucide-react";

import { assetUrl } from "../services/api.js";
import { loadImage } from "../services/imageCache.js";
import { usePlayback } from "../services/usePlayback.js";
import LayerSelect from "./LayerSelect.jsx";
import "./ScenePlayer.css";

const sameUrl = (url) => url;
const shortDay = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

/** The image being viewed can be the first pass of a fixed comparison. */
export function PassDates({ first, last, before, after, displayDate, preview, onPick }) {
  const sameYear = first.date.slice(0, 4) === last.date.slice(0, 4);
  const date = (day) => sameYear && day.slice(0, 4) === last.date.slice(0, 4) ? shortDay.format(Date.parse(day)) : day;
  const endpoint = (pass, value) => {
    const label = <><time dateTime={pass.date} title={pass.date}>{date(pass.date)}</time>{value && " " + value}
      {pass.quality && <small> {pass.quality}</small>}</>;
    if (!onPick) return <span>{label}</span>;
    return <button type="button" aria-current={pass.date === (displayDate ?? last.date) ? "date" : undefined}
      onClick={() => onPick(pass.date)}><span className="visually-hidden">Preview </span>{label}</button>;
  };
  return (
    <span className="pass-dates">
      {endpoint(first, before)}
      <span> → </span>
      {endpoint(last, after)}
      {displayDate && displayDate !== last.date && <span className="pass-showing">Viewing {date(displayDate)}{preview && <> · {preview}</>}</span>}
    </span>
  );
}

function Legend({ product, imageRange, ramp, text, showFootprint }) {
  if (!ramp && product === "GUNW" && imageRange) {
    ramp = {
      className: "ramp-displacement",
      labels: [`−${imageRange} mm (away)`, "0", `+${imageRange} mm (toward)`],
    };
  }
  return (
    <div className="scene-legend small">
      {ramp?.className === "ramp-water" ? (
        <ul className="pass-swatches">
          <li><i className="pass-water" />{ramp.labels[0]}</li>
          <li><i className="pass-gray" />{ramp.labels[1]}</li>
        </ul>
      ) : ramp ? (
        <>
          <div className={`ramp ${ramp.className}`} aria-hidden="true" />
          <div className="ramp-labels muted">
            {ramp.labels.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
        </>
      ) : null}
      {showFootprint && <p className="pass-swatches"><i className="pass-omit" />Hatching · excluded from open-water values</p>}
      <p className="muted">{text}</p>
    </div>
  );
}

/** A chosen "before" pass beside the slider's pass. */
function PairedPasses({ scenes, scene, beforeIndex, onBeforeChange, imageUrl, dateLabel, referenceNotes, endPicker, distinctDates }) {
  const beforeScene = scenes[beforeIndex];
  const problem = referenceNotes?.get(beforeScene.date);
  return (
    <>
      {problem && !endPicker && <p role="status" className="pass-caution">Visual comparison only · {problem}</p>}
      <div className="compare">
        <figure>
          <figcaption>
            <span>From{beforeScene.quality && " · " + beforeScene.quality}</span>
            <label className="pass-jump">
              {beforeScene.date}
              <select value={beforeIndex} onChange={(e) => onBeforeChange(Number(e.target.value))} aria-label="Before date">
                {scenes.map((s, i) => (
                  <option key={s.date} value={i} disabled={distinctDates && s.date === scene.date}>
                    {s.date}
                    {dateLabel?.(s) ?? ""}
                    {referenceNotes?.get(s.date) && " · " + referenceNotes.get(s.date)}
                  </option>
                ))}
              </select>
            </label>
          </figcaption>
          <img src={imageUrl(assetUrl(beforeScene.image_url))} alt={`Site on ${beforeScene.date}`} />
        </figure>
        <figure>
          <figcaption>
            <span>To{scene.quality && " · " + scene.quality}</span>
            {endPicker ? <label className="pass-jump">{scene.date}{endPicker}</label> : <time dateTime={scene.date}>{scene.date}</time>}
          </figcaption>
          <img src={imageUrl(assetUrl(scene.image_url))} alt={`Site on ${scene.date}`} />
        </figure>
      </div>
    </>
  );
}

/** Play/pause and the date slider, with the tour's marked frames on it. */
function PlayControls({ index, last, date, playing, setPlaying, onIndexChange, guide, scenes, reference }) {
  // The slider covers calendar days, snapping to the closest acquired pass.
  // Keep an ordinal fallback for duplicate dates in catalog imagery.
  const start = Date.parse(scenes[0].date);
  const offsets = scenes.map((s) => (Date.parse(s.date) - start) / 86400000);
  const scale = offsets.every((day, i) => Number.isFinite(day) && (!i || day > offsets[i - 1]))
    ? offsets : scenes.map((_, i) => i);
  const span = scale[last];
  const nearest = (value) => scale.reduce((best, day, i) =>
    Math.abs(day - value) < Math.abs(scale[best] - value) ? i : best, 0);
  const show = (i) => {
    setPlaying(false);
    onIndexChange(i);
  };
  return (
    <div className="scene-controls">
      <button type="button" className="btn btn-secondary btn-small" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}>
        {playing ? "❚❚ Pause" : "▶ Play"}
      </button>
      <span className="scene-slider">
        <input
          type="range"
          min={0}
          max={span}
          value={scale[index] ?? span}
          aria-label="Scene date"
          aria-valuetext={date}
          onChange={(e) => show(nearest(Number(e.target.value)))}
          onKeyDown={(e) => {
            const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 5, PageDown: -5 }[e.key];
            if (!by) return;
            e.preventDefault();
            show(Math.min(last, Math.max(0, index + by)));
          }}
        />
        {span > 0 && <span className="pass-ticks" aria-hidden="true">
          {scale.map((day, i) => <i key={i} data-active={index === i || undefined}
            data-reference={reference === i || undefined} style={{ left: 100 * day / span + "%" }} />)}
        </span>}
        {guide?.map((g) => (
          <button
            key={g.index}
            type="button"
            className="scene-guide"
            style={{ "--f": span > 0 ? scale[g.index] / span : 0 }}
            title={`Show ${g.label}`}
            aria-label={`Show ${g.label}`}
            onClick={() => show(g.index)}
          />
        ))}
      </span>
    </div>
  );
}

/**
 * The "before" pass (the parent's, when it keeps one) and whether the docked
 * comparison is open. A new `comparison` (from a story or a link) picks its
 * "before" pass. Dates restored from a link are ready to read, not edit.
 */
function useBeforePass({ comparison, before, onBeforeChange, docked }) {
  const [ownBefore, setOwnBefore] = useState(comparison?.before ?? 0);
  const [comparisonOpen, setComparisonOpen] = useState(!docked);
  const [shownComparison, setShownComparison] = useState(comparison);
  if (comparison !== shownComparison) {
    setShownComparison(comparison);
    if (comparison) {
      setOwnBefore(comparison.before ?? 0);
    }
  }
  return { beforeIndex: before ?? ownBefore, setBeforeIndex: onBeforeChange ?? setOwnBefore, comparisonOpen, setComparisonOpen };
}

function PassSelect({ index, scenes, onPick, jumpNotes, exclude }) {
  return (
    <select aria-label="Jump to pass" value={index} onChange={(e) => onPick(Number(e.target.value))}>
      {scenes.map((s, i) => {
        const gap = i && (Date.parse(s.date) - Date.parse(scenes[i - 1].date)) / 86400000;
        const reason = jumpNotes?.get(s.date);
        return <option key={i} value={i} disabled={i === exclude}>
          {s.date}{reason && reason !== "same pass" && " · " + reason + " · images only"}
          {gap > 0 && " · +" + gap + " days"}{s.mode && " · " + s.mode}{s.quality && " · " + s.quality}
        </option>;
      })}
    </select>
  );
}

/** The pass's date, quality and place in the series. */
function SceneCaption({ scene, index, scenes, picker }) {
  return (
    <div className="scene-caption">
      <label className="pass-jump">
        <strong>{scene.date}</strong>
        {picker}
      </label>
      {scene.quality && <span className={`badge badge-${scene.quality}`}>{scene.quality}</span>}
      <span className="muted small">
        pass {index + 1} of {scenes.length}
      </span>
    </div>
  );
}

/** The before/after pair: under a heading, or (docked under the map) in a Compare panel with the legend. */
function Comparison({ docked, open, onOpenChange, compact, dateAction, children }) {
  const details = useRef(null);
  useEffect(() => {
    if (!compact || !open) return;
    const escape = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.target instanceof HTMLOptionElement || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      details.current.open = false;
      details.current.querySelector("summary").focus({ preventScroll: true });
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [compact, open]);
  if (!docked) {
    return (
      <>
        <h3>Before / after</h3>
        {children}
      </>
    );
  }
  return (
    <details className="scene-comparison" ref={details} open={open} onToggle={(event) => onOpenChange(event.currentTarget.open)}>
      <summary>{compact ? <><CalendarDays size={15} aria-hidden="true" />{open ? "Done" : dateAction}</>
        : open ? "Hide comparison" : "Compare passes"}</summary>
      {open && (
        <div className="scene-comparison-body">
          {children}
        </div>
      )}
    </details>
  );
}

/**
 * Steps through a place's NISAR passes. The selected pass is drawn on the
 * map by the parent; this holds the controls plus a before/after pair.
 * Docked under the map it is the one place to play, scrub and pick a layer,
 * whatever is on the map: a study site, a gallery place or a drawn area.
 */
export default function ScenePlayer({
  scenes,
  index,
  onIndexChange,
  opacity,
  onOpacityChange,
  product,
  imageRange,
  legend,
  ramp = null,
  showFootprint = false,
  referenceNotes = null,
  jumpNotes = null,
  title = "NISAR images over time",
  preload = true,
  docked = false,
  // Image layers: the choices, the selected one and a function that maps an
  // image's URL to that layer's (see services/layers.js).
  layers = null,
  layer = null,
  onLayerChange = () => {},
  imageUrl = sameUrl,
  // The "before" pass of the comparison, when the parent needs it too (a
  // change map is drawn between it and the slider's pass).
  before = null,
  onBeforeChange = null,
  onComparisonToggle = null,
  onClearComparison = null,
  comparison = null,
  // Ordinary workspace selections have a persistent reading and an editor.
  // Tours and catalog views keep their always-visible playback controls.
  result = null,
  dateAction = "Edit dates",
  distinctDates = false,
  previewIndex = null,
  onPreview = null,
  onRestore = null,
  layersHost = null,
  // (i) => promise that resolves when frame i can be drawn, for frames that
  // are computed rather than downloaded. Playback waits on it.
  ready = null,
  // The frame playback loops back to (default: the first).
  loopFrom = 0,
  // A line under the controls about the selected layer; more for the legend.
  note = null,
  legendExtra = null,
  // (scene) => text added after a date in the "before" menu, e.g. " (after)".
  dateLabel = null,
  // Frames to point at on the slider (the guided tour): [{ index, label }],
  // each a yellow line that shows its frame when clicked.
  guide = null,
}) {
  const { beforeIndex, setBeforeIndex, comparisonOpen, setComparisonOpen } = useBeforePass({ comparison, before, onBeforeChange, docked });
  const compact = Boolean(result);
  const pickDate = (next) => {
    if (compact && (!distinctDates || next !== beforeIndex)) onComparisonToggle?.(true, beforeIndex);
    onIndexChange(next);
  };
  const last = scenes.length - 1;
  const cursor = previewIndex ?? index;
  const scrub = onPreview ?? pickDate;
  const [playing, setPlaying] = usePlayback({
    count: scenes.length,
    index: cursor,
    urlAt: (i) => (scenes[i]?.image_url ? imageUrl(assetUrl(scenes[i].image_url)) : null),
    ready,
    first: loopFrom,
    onIndexChange: scrub,
  });

  // Skip preloading when the caller uses large catalog browse images.
  useEffect(() => {
    if (!preload) return;
    scenes.forEach((s) => {
      if (s.image_url) loadImage(imageUrl(assetUrl(s.image_url)));
    });
  }, [scenes, preload, imageUrl]);

  if (!scenes.length) return null;
  const scene = scenes[index] ?? scenes[last];

  const picker = <PassSelect exclude={distinctDates && onPreview ? beforeIndex : null} index={index} scenes={scenes} jumpNotes={jumpNotes} onPick={(i) => { setPlaying(false); pickDate(i); }} />;
  const pairedPasses = (
    <PairedPasses
      distinctDates={distinctDates}
      endPicker={compact ? picker : null}
      scenes={scenes}
      scene={scene}
      beforeIndex={Math.min(beforeIndex, last)}
      onBeforeChange={(i) => { setPlaying(false); setBeforeIndex(i); }}
      imageUrl={imageUrl}
      dateLabel={dateLabel}
      referenceNotes={referenceNotes}
    />
  );
  const legendBlock = (
    <>
      <Legend product={product} imageRange={imageRange} ramp={ramp} text={legend} showFootprint={showFootprint} />
      {legendExtra}
    </>
  );
  const controls = (
    <PlayControls
      index={cursor}
      last={last}
      date={scenes[cursor]?.date ?? scene.date}
      scenes={scenes}
      reference={comparisonOpen || layer === "change" || onClearComparison ? beforeIndex : null}
      playing={playing}
      setPlaying={setPlaying}
      onIndexChange={scrub}
      guide={guide}
    />
  );
  const layerControls = (
    <>
      <LayerSelect layers={layers} value={layer} onChange={onLayerChange} />
      <label className="small opacity">
        <span>{docked ? "Opacity" : "Map overlay opacity"}</span>
        <input type="range" min={0} max={1} step={0.05} value={opacity}
          aria-label="Map overlay opacity" onChange={(e) => onOpacityChange(Number(e.target.value))} />
      </label>
    </>
  );
  const layerPanel = <div className="scene-layers">{layerControls}{legendBlock}</div>;
  return (
    <section className={compact ? "scenes scenes-docked reading-dock" : docked ? "scenes scenes-docked" : "panel scenes"} aria-label="NISAR images">
      <h3 className={docked ? "visually-hidden" : undefined}>{title}</h3>
      {compact && layersHost && createPortal(layerPanel, layersHost)}
      {result ?? <div className="scene-player">
        <SceneCaption scene={scene} index={index} scenes={scenes} picker={picker} />
        {controls}
        {layerControls}
        {!docked && legendBlock}
        {note && <div className="scene-note small">{note}</div>}
      </div>}
      <Comparison docked={docked} compact={compact} dateAction={dateAction} open={comparisonOpen} onOpenChange={(open) => {
        if (open || compact) setPlaying(false);
        setComparisonOpen(open);
        if (!compact) onComparisonToggle?.(open, beforeIndex);
      }}>
        {pairedPasses}
        {compact && controls}
        {onPreview && <div className="pass-preview">
          <span>Viewing {scenes[cursor]?.date}</span>
          <button type="button" className="btn btn-secondary btn-small" disabled={cursor === index || cursor === beforeIndex}
            onClick={() => { setPlaying(false); setBeforeIndex(cursor); }}>Use as start</button>
          <button type="button" className="btn btn-secondary btn-small" disabled={cursor === beforeIndex || cursor === index}
            onClick={() => { setPlaying(false); pickDate(cursor); }}>Use as end</button>
        </div>}
        {(compact || onClearComparison) && <div className="date-editor-footer">
          {compact && <span className="muted">pass {cursor + 1} of {scenes.length}</span>}
          {onRestore && <button className="btn btn-link btn-small" type="button"
            onClick={() => { setPlaying(false); onRestore(); }}>Restore story dates</button>}
          {onClearComparison && (
            <button className="btn btn-link btn-small" type="button" onClick={(event) => {
              event.currentTarget.closest("details")?.querySelector("summary")?.focus();
              setComparisonOpen(false);
              onClearComparison();
            }}>Clear pair</button>
          )}
        </div>}
        {compact && !layersHost && layerPanel}
        {!compact && docked && legendBlock}
      </Comparison>
    </section>
  );
}
