import { History, Redo2, Share2, Undo2 } from "lucide-react";
import { useState } from "react";
import { InvestigationDialog, InvestigationShare } from "./InvestigationShare.jsx";
import { mapDescription } from "../investigation.js";
import { captureFraming } from "../drafts.js";

function Steps({ history, compact = false }) {
  const { cursor, entries, go } = history;
  return (
    <div className={compact ? "map-history-steps compact" : "map-history-steps"}>
      <button type="button" className="btn btn-secondary map-action" title="Undo map change" aria-label="Undo map change"
        disabled={cursor <= 0} onClick={() => go(cursor - 1)}>
        <Undo2 size={16} aria-hidden="true" />{!compact && "Undo"}
      </button>
      <button type="button" className="btn btn-secondary map-action" title="Redo map change" aria-label="Redo map change"
        disabled={cursor >= entries.length - 1} onClick={() => go(cursor + 1)}>
        <Redo2 size={16} aria-hidden="true" />{!compact && "Redo"}
      </button>
    </div>
  );
}

function HistoryDialog({ history, onClose }) {
  const { entries, cursor, go, clear } = history;
  return (
    <InvestigationDialog title="Map history" onClose={onClose}>
      <p className="small muted">Last 30 map configurations in this tab. Saved findings stay in your notebook.</p>
      <div className="map-history-controls">
        <Steps history={history} />
        <button className="btn btn-link" type="button" onClick={clear} disabled={entries.length <= 1}>Clear history</button>
      </div>
      <ol className="map-history-list">
        {entries.map(({ view }, i) => (
          <li key={i}>
            <button type="button" aria-current={cursor === i ? "step" : undefined} onClick={() => { go(i); onClose(); }}>
              <strong>{view?.name ?? "Whole world"}{i === cursor && " · Current"}</strong>
              {view && <span>{mapDescription(view)}</span>}
            </button>
          </li>
        )).reverse()}
      </ol>
    </InvestigationDialog>
  );
}

export default function InvestigationTools({ ws }) {
  const [dialog, setDialog] = useState(null);
  const { history, draft, ui, sel } = ws;
  const close = () => setDialog(null);
  const shareMap = () => {
    const snapshot = captureFraming(ws, draft);
    if (snapshot.view.site && snapshot.view.from && !snapshot.view.catalog && !sel.inspection) {
      snapshot.singleImage = ws.act.imageDraft(snapshot.view);
    }
    ui.setShareDraft(snapshot);
  };
  const share = ui.shareDraft;
  const pair = share?.view;
  // Optional inspection state belongs to this exact pair. A report can
  // preview different dates while the underlying map is still open.
  const includeInspection = sel.inspection && pair?.mapView === "2d" && !pair.catalog &&
    pair.from && pair.to && pair.from !== pair.to &&
    ["site", "place", "from", "to", "layer", "removeShift"].every((key) => pair[key] === draft?.view[key]);
  return (
    <>
      {draft && !ui.drawing && (
        <button type="button" className="btn btn-secondary map-action investigation-share" title="Share the current map and its evidence"
          aria-label="Share investigation" onClick={shareMap}>
          <Share2 size={15} aria-hidden="true" /><span>Share</span>
        </button>
      )}
      <Steps history={history} compact />
      {share && <InvestigationShare draft={share} inspection={includeInspection ? sel.inspection : null}
        onClose={() => ui.setShareDraft(null)} />}
      <button type="button" className="btn btn-secondary map-action history-open" title="Map history" aria-label="Map history"
        onClick={() => setDialog({ history: true })}><History size={16} aria-hidden="true" /></button>
      {(ui.mapWarning || sel.received) && (
        <div className="investigation-status">
          {ui.mapWarning ? <span role="alert">{ui.mapWarning}</span>
            : <button className="btn btn-link" type="button" onClick={() => setDialog({ draft: sel.received, received: true })}>
              Shared investigation · View evidence{sel.received.notes && " and notes"}
            </button>}
          <button type="button" className="btn btn-link" aria-label="Dismiss message"
            onClick={() => ui.mapWarning ? ui.setMapWarning(null) : sel.setReceived(null)}>×</button>
        </div>
      )}
      {dialog?.draft && <InvestigationShare draft={dialog.draft} live={draft} received={dialog.received} onClose={close} />}
      {dialog?.history && <HistoryDialog history={history} onClose={close} />}
    </>
  );
}
