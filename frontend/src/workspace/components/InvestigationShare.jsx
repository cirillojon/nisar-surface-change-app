import { useEffect, useId, useRef, useState } from "react";

import { pauseAllPlayback } from "../../services/usePlayback.js";
import { investigationLink, mapDescription } from "../investigation.js";
import "./investigations.css";

export function InvestigationDialog({ title, onClose, children }) {
  const id = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    pauseAllPlayback();
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog className="save-dialog-host investigation-dialog" ref={dialog} aria-labelledby={id}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="save-dialog">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="btn btn-link" onClick={onClose}>Close</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Never claim a data revision after the recipient selects a different pair. */
function LiveEvidence({ draft, live }) {
  const captured = draft.evidence;
  const current = live?.evidence;
  if (!captured || !current || !draft.view || !live.view) return null;
  const keys = ["site", "place", "bbox", "line", "from", "to", "date", "previewDate", "layer", "removeShift", "motion", "catalog"];
  if (keys.some((k) => JSON.stringify(draft.view[k]) !== JSON.stringify(live.view[k]))) {
    return <p className="small muted">The map selection differs from this saved view.</p>;
  }
  if (current.display === "Unavailable at capture") return <p role="status">Live comparison unavailable.</p>;
  const changed = ["display", "readings", "quality", "coverage", "reference", "footprint", "granule", "background"]
    .filter((k) => captured[k] != null && current[k] != null && current[k] !== captured[k]);
  if (!changed.length) return null;
  return <section className="save-evidence" role="status">
    <strong>Live data differs from the shared snapshot</strong>
    <p>{[current.label, current.display, current.quality].filter(Boolean).join(" · ")}</p>
    {current.readings && <p>{current.readings}</p>}
    {changed.includes("coverage") && <p>{current.coverage}% valid</p>}
    {changed.includes("footprint") && <p>{current.footprint}</p>}
    {changed.includes("reference") && <p>Live reference · {current.reference}</p>}
    {changed.includes("granule") && <p>{current.granule}</p>}
    {changed.includes("background") && <p>Live background · {current.background}</p>}
  </section>;
}

/** Preview the actual snapshot and the disclosure choice before copying. */
export function InvestigationShare({ draft: source, live, onClose, received = false, inspection = source.view.inspection }) {
  const [imageOnly, setImageOnly] = useState(false);
  const draft = imageOnly ? source.singleImage : source;
  const [includeNotes, setIncludeNotes] = useState(false);
  const [includeInspection, setIncludeInspection] = useState(Boolean(inspection));
  const [fitArea, setFitArea] = useState(false);
  const [notes, setNotes] = useState(draft.notes ?? "");
  const [copied, setCopied] = useState(null);
  const [capturedAt] = useState(() => draft.evidence?.capturedAt ?? draft.createdAt ?? new Date().toISOString());
  const evidence = { ...draft.evidence, capturedAt };
  const reference = evidence.reference && String(evidence.reference).split(" · NISAR_")[0];
  const view = { ...draft.view, camera: fitArea ? undefined : draft.view.camera,
    inspection: includeInspection ? inspection : undefined };
  const visualOnly = view.site && view.from && evidence.comparisonNote && !evidence.readings;
  const datedReadings = view.site && view.from && evidence.readings && !view.catalog;
  const link = investigationLink({ ...draft, view, notes, evidence }, { includeNotes });
  const field = useRef(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("Link copied");
    } catch {
      field.current?.select();
      setCopied("Copy unavailable. Copy the selected link manually.");
    }
  };
  return (
    <InvestigationDialog title={received ? "Shared investigation" : "Share investigation"} onClose={onClose}>
      {source.singleImage && <label className="investigation-check">
        <input type="checkbox" checked={imageOnly} onChange={(e) => { setImageOnly(e.target.checked); setCopied(null); }} />
        Share only the image on {source.singleImage.view.date}
      </label>}
      <section className="save-evidence" aria-label="Investigation snapshot">
        <strong>{view.name ?? view.site ?? view.place ?? "Map selection"}</strong>
        <p className="snapshot-measurement">{[visualOnly && view.to + " only", evidence.label, evidence.display, evidence.passes].filter(Boolean).join(" · ")}</p>
        {visualOnly && <p className="snapshot-warning">{evidence.comparisonNote}</p>}
        {evidence.readings && <p>{evidence.readings}</p>}
        {!datedReadings && <p>{mapDescription(view)}</p>}
        {datedReadings && view.previewDate && <p>Image on map · {view.previewDate}</p>}
        {view.line && <details><summary>All coordinates</summary><p>{view.line.map((p) => p.join(", ")).join(" → ")}</p></details>}
        {reference && <p className="muted">Reference · {reference}</p>}
        {(evidence.quality || evidence.mode || evidence.coverage != null) && <p className="muted">
          {[evidence.date ?? view.to, evidence.mode, evidence.quality, evidence.coverage != null && `${evidence.coverage}% valid`].filter(Boolean).join(" · ")}
        </p>}
        {evidence.caption && <p>{evidence.caption}</p>}
        {evidence.footprint && <p>{evidence.footprint}</p>}
        {!visualOnly && evidence.comparisonNote && <p>{evidence.comparisonNote}</p>}
        {evidence.limits?.map((limit, i) => <p key={i}>{limit}</p>)}
        <details>
          <summary>Map settings, sources and capture time</summary>
          {datedReadings && <p>{mapDescription(view)}</p>}
          {evidence.background && <p>Background at capture · {evidence.background}</p>}
          {evidence.source && <p>{evidence.source}</p>}
          {reference && reference !== evidence.reference && <p>Reference · {evidence.reference}</p>}
          <p>{[evidence.frame, evidence.correction, evidence.granule, view.catalog?.granuleId, capturedAt].filter(Boolean).join(" · ")}</p>
        </details>
      </section>
      {received && <p className="small muted">This snapshot came from a shared link. Check the live data for updates.</p>}
      {received && <LiveEvidence draft={draft} live={live} />}
      {received && draft.notes && <section><strong>Sender’s notes</strong><p className="investigation-notes">{draft.notes}</p></section>}
      {draft.view.camera && <label className="save-field">
        <span>Map framing</span>
        <select value={fitArea ? "area" : "frame"} onChange={(e) => { setFitArea(e.target.value === "area"); setCopied(null); }}>
          <option value="frame">This framing · {draft.view.mapView === "3d" ? "camera and tilt" : "center and zoom"}</option>
          <option value="area">Fit study area</option>
        </select>
      </label>}
      {inspection && <div>
        <label className="investigation-check">
          <input type="checkbox" checked={includeInspection} onChange={(e) => { setIncludeInspection(e.target.checked); setCopied(null); }} />
          Include my inspection
        </label>
        <p className="small muted" role="status">{includeInspection
          ? [inspection.mode === "swipe" ? `Swipe divider at ${inspection.cut ?? 50}%`
            : { before: "Before image", after: "After image", counted: "Counted pixels", change: "Change inspector" }[inspection.mode],
            inspection.framed && "cluster outline", inspection.point && `selected point ${inspection.point.latitude.toFixed(5)}, ${inspection.point.longitude.toFixed(5)}`].filter(Boolean).join(" · ")
          : "The map will open without inspection tools or a selected point."}</p>
      </div>}
      <label className="investigation-check">
        <input type="checkbox" checked={includeNotes} onChange={(e) => { setIncludeNotes(e.target.checked); setCopied(null); }} />
        Include notes in this link
      </label>
      {includeNotes && <label className="save-field">
        Notes
        <textarea rows={3} value={notes} maxLength={4000} onChange={(e) => { setNotes(e.target.value); setCopied(null); }} />
      </label>}
      <p className="small muted">Anyone with the link can see coordinates, evidence and included notes.
        {view.camera ? " Live data and screen size can affect the view." : " Live data may change."}</p>
      {link ? (
        <>
          <input className="investigation-link" aria-label="Investigation link" readOnly ref={field} value={link} onFocus={(e) => e.target.select()} />
          <div className="save-actions">
            <span role="status" className="small">{copied}</span>
            <button type="button" className="btn btn-primary" onClick={copy}>Copy link</button>
          </div>
        </>
      ) : (
        <p role="alert" className="error">{view.line
          ? "Check the profile line (2–50 points, 1–100 km) or shorten the notes."
          : "The view is invalid or too large for a link. Check the map settings or shorten the notes."}</p>
      )}
    </InvestigationDialog>
  );
}

export default InvestigationShare;
