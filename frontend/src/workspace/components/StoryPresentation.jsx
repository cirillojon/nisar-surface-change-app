import { useEffect, useRef } from "react";
import { useStableCallback } from "../../services/useStableCallback.js";
import { mapDescription, validInvestigationView } from "../investigation.js";
import "./presentation.css";

export default function StoryPresentation({ ws }) {
  if (!ws.notebook.presentation || !ws.active || ws.tour.touring) return null;
  return <Briefing ws={ws} />;
}

function Briefing({ ws }) {
  const { presentation, setPresentation } = ws.notebook;
  const { title, notes, items, index } = presentation;
  const current = items[index];
  const { evidence = {}, view } = current;
  const panel = useRef(null);
  const heading = useRef(null);
  const show = useStableCallback(() => {
    if (validInvestigationView(view)) ws.act.showSavedFinding(current);
    heading.current?.focus({ preventScroll: true });
    panel.current?.scrollTo?.({ top: 0 });
  });
  useEffect(() => { show(); }, [current, show]);
  const step = (offset) => setPresentation((state) => {
    if (!state?.items[state.index + offset]) return state;
    return { ...state, index: state.index + offset };
  });
  const exit = () => {
    setPresentation(null);
    ws.act.switchMode("mine");
    requestAnimationFrame(() => {
      const buttons = ws.refs.sidebarRef.current?.querySelectorAll("[data-present-story]") ?? [];
      [...buttons].find((button) => button.dataset.presentStory === presentation.id)?.focus();
    });
  };
  const key = useStableCallback((event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") exit();
    else if (event.key === "ArrowRight" || event.key === "PageDown") step(1);
    else if (event.key === "ArrowLeft" || event.key === "PageUp") step(-1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  useEffect(() => {
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [key]);

  const live = ws.draft?.view;
  const canMap = validInvestigationView(view);
  const matches = canMap && live && ["site", "place", "line", "bbox", "from", "to", "date"].every((k) =>
    view[k] == null || JSON.stringify(view[k]) === JSON.stringify(live[k]));
  return (
    <section className="story-presentation" aria-label="Story presentation" data-map-ready={Boolean(matches)}>
      <nav aria-label="Presentation controls">
        <button type="button" className="btn btn-secondary" disabled={!index} onClick={() => step(-1)}>Previous</button>
        <span aria-live="polite">{index + 1} of {items.length}</span>
        <button type="button" className="btn btn-primary" disabled={index === items.length - 1} onClick={() => step(1)}>Next</button>
        <button type="button" className="btn btn-link" onClick={exit} aria-label="Exit presentation">Exit</button>
      </nav>
      <article ref={panel} key={current.id}>
        <p className="muted">{title}</p>
        {index === 0 && notes && <p className="briefing-notes">Introduction · {notes}</p>}
        <h2 tabIndex={-1} ref={heading}>{current.title}</h2>
        <p>{view?.name}</p>
        <p className="muted">{view && mapDescription(view)}</p>
        {!matches && <p role="status">{ws.ui.mapWarning || (canMap ? "Waiting for this map. Saved evidence below." : "No restorable map for this finding.")}</p>}
        <h3>Saved evidence</h3>
        <strong>{[evidence.label, evidence.display].filter(Boolean).join(" · ")}</strong>
        {evidence.readings && <p>{evidence.readings}</p>}
        {evidence.caption && <p>{evidence.caption}</p>}
        {current.notes && <><h3>Your notes</h3><p className="briefing-notes">{current.notes}</p></>}
        <h3>Source and limits</h3>
        <p>{[evidence.quality, evidence.mode, evidence.source].filter(Boolean).join(" · ") || "Source unavailable"}</p>
        {evidence.reference && <p>Reference · {evidence.reference}</p>}
        {evidence.footprint && <p>{evidence.footprint}</p>}
        {evidence.comparisonNote && <p>{evidence.comparisonNote}</p>}
        {evidence.limits?.map((limit, i) => <p key={i}>{limit}</p>)}
        <p className="muted">The map uses live imagery. Measurements were saved {current.createdAt?.slice(0, 10) || "in this browser"}.</p>
        {matches && <button type="button" className="btn btn-secondary" onClick={() => setPresentation(null)}>Explore this map</button>}
      </article>
    </section>
  );
}
