import { ArchiveRestore, Download, HardDrive, Upload } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";

import { downloadText, findingLink, slugify, storyMarkdown } from "../services/notebook.js";
import InvestigationShare from "../workspace/components/InvestigationShare.jsx";
import "./notebook.css";

const MarketUpdate = lazy(() => import("../workspace/markets/MarketUpdate.jsx"));
const dayFmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmt = (iso) => (iso ? dayFmt.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso)) : "");

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** What the app showed when the finding was saved, in one line. */
function evidenceLine(f) {
  const e = f.evidence ?? {};
  const parts = [
    f.view?.name,
    e.label && e.display ? `${e.label} ${e.display}` : e.display ?? e.label,
    e.start && e.end && e.start !== e.end ? `${fmt(e.start)} – ${fmt(e.end)}` : fmt(e.date ?? e.start),
    f.view?.layerLabel,
  ].filter(Boolean);
  return parts.join(" · ");
}

/**
 * Editing a title and notes: null while not editing, else the draft being
 * written, taken from the saved values when editing starts (so it is never a
 * stale copy of them).
 */
function useDraft(saved, onSave) {
  const [draft, setDraft] = useState(null);
  return {
    draft,
    editing: draft !== null,
    start: () => setDraft({ title: saved.title, notes: saved.notes ?? "" }),
    change: (field, value) => setDraft((d) => ({ ...d, [field]: value })),
    cancel: () => setDraft(null),
    save: () => {
      onSave({ title: draft.title.trim() || saved.title, notes: draft.notes.trim() });
      setDraft(null);
    },
  };
}

function CopyLinkButton({ link }) {
  const [copied, setCopied] = useState(null);
  const label = { ok: "Copied ✓", blocked: "Copy blocked" }[copied] ?? "Copy link";
  return (
    <button
      type="button"
      className="btn btn-small btn-secondary"
      onClick={async () => {
        setCopied((await copyText(link)) ? "ok" : "blocked");
        window.setTimeout(() => setCopied(null), 1800);
      }}
    >
      {label}
    </button>
  );
}

/** What the app showed when the finding was saved, kept apart from the viewer's notes. */
function FindingData({ f }) {
  const e = f.evidence ?? {};
  return (
    <section className="note-data" aria-label="From the data">
      <p className="note-label">From the data · app-generated</p>
      <p className="small">{evidenceLine(f) || "—"}</p>
      {e.readings && <p className="small">{e.readings}</p>}
      {e.comparisonNote && <p className="small muted">{e.comparisonNote}</p>}
      {e.caption && <p className="small muted">{e.caption}</p>}
      {e.footprint && <p className="small muted">{e.footprint}</p>}
      {e.mode && <p className="small muted">Acquisition mode {e.mode}</p>}
      <p className="small muted">Saved {fmt(f.createdAt)}{e.source ? ` · ${e.source}` : ""}</p>
    </section>
  );
}

/** Reorder or take out a finding in a story; add a loose one to a story, or delete it. */
function StoryActions({ f, stories, inStory, notebook, onMove }) {
  if (inStory) {
    return (
      <>
        <button type="button" className="btn btn-small btn-secondary" aria-label="Move up" onClick={() => onMove(-1)}>↑</button>
        <button type="button" className="btn btn-small btn-secondary" aria-label="Move down" onClick={() => onMove(1)}>↓</button>
        <button type="button" className="btn btn-small btn-link" onClick={() => notebook.removeFromStory(inStory, f.id)}>
          Take out of story
        </button>
      </>
    );
  }
  const others = stories.filter((s) => !s.findingIds.includes(f.id));
  return (
    <>
      {others.length > 0 && (
        <select
          className="note-add"
          value=""
          aria-label={`Add “${f.title}” to a story`}
          onChange={(ev) => ev.target.value && notebook.addToStory(ev.target.value, f.id)}
        >
          <option value="">Add to story…</option>
          {others.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      )}
      <button type="button" className="btn btn-small btn-link" onClick={() => notebook.removeFinding(f.id)}>
        Delete
      </button>
    </>
  );
}

function FindingActions({ f, editor, onShow, onOpenEvidence, story }) {
  const [sharing, setSharing] = useState(false);
  if (editor.editing) {
    return (
      <>
        <button type="button" className="btn btn-small btn-primary" onClick={editor.save}>Save</button>
        <button type="button" className="btn btn-small btn-secondary" onClick={editor.cancel}>Cancel</button>
      </>
    );
  }
  const link = (f.kind === "moment" || f.kind === "market") && findingLink(f);
  const space = f.kind === "market" && new URLSearchParams(f.market.search).get("space");
  const sharedView = f.view?.place
    ? { ...f.view, from: f.view.from ?? f.evidence?.start, to: f.view.to ?? f.evidence?.end }
    : f.view;
  return (
    <>
      <button type="button" className="btn btn-small btn-primary" onClick={() => onShow(f)}>
        {space === "research" ? "Open research" : space === "briefing" ? "Open briefing" : "Show on map"}
      </button>
      <button type="button" className="btn btn-small btn-secondary" onClick={editor.start}>Edit</button>
      {f.kind === "moment" && f.source?.slug && (
        <button type="button" className="btn btn-small btn-secondary" onClick={() => onOpenEvidence(f)}>Evidence card</button>
      )}
      {(f.kind === "view" || f.view?.camera) && f.view ? (
        <>
          <button type="button" className="btn btn-small btn-secondary" onClick={() => setSharing(true)}>Share investigation</button>
          {sharing && <InvestigationShare draft={{ ...f, view: sharedView }} onClose={() => setSharing(false)} />}
        </>
      ) : link && <CopyLinkButton link={link} />}
      <StoryActions f={f} {...story} />
    </>
  );
}

function FindingItem({ f, stories, inStory, notebook, onShow, onOpenEvidence, onMove }) {
  const editor = useDraft(f, (changes) => notebook.updateFinding(f.id, changes));
  const { draft } = editor;
  return (
    <li className="note-item">
      <div className="note-head">
        {draft ? (
          <input className="note-title-input" value={draft.title} onChange={(ev) => editor.change("title", ev.target.value)} aria-label="Title" />
        ) : (
          <strong className="note-title">{f.title}</strong>
        )}
        <span className="note-kind small">{f.kind === "moment" ? "Story moment" : f.kind === "market" ? "Market" : "Map view"}</span>
      </div>
      <section className="note-yours" aria-label="Your notes">
        <p className="note-label">Your notes</p>
        {draft ? (
          <textarea value={draft.notes} onChange={(ev) => editor.change("notes", ev.target.value)} rows={3} aria-label="Your notes" />
        ) : (
          <p className="small">{f.notes || <span className="muted">No notes yet.</span>}</p>
        )}
      </section>
      <FindingData f={f} />
      {f.kind === "market" && <Suspense fallback={null}><MarketUpdate market={f.market}/></Suspense>}
      <div className="note-actions">
        <FindingActions
          f={f}
          editor={editor}
          onShow={onShow}
          onOpenEvidence={onOpenEvidence}
          story={{ stories, inStory, notebook, onMove }}
        />
      </div>
    </li>
  );
}

function UserStory({ story, findings, notebook, onShow, onOpenEvidence }) {
  const editor = useDraft(story, (changes) => notebook.updateStory(story.id, changes));
  const { draft } = editor;
  const byId = new Map(findings.map((f) => [f.id, f]));
  const items = story.findingIds.map((id) => byId.get(id)).filter(Boolean);
  return (
    <section className="user-story" aria-label={story.title}>
      <div className="note-head">
        {draft ? (
          <input className="note-title-input" value={draft.title} onChange={(ev) => editor.change("title", ev.target.value)} aria-label="Story title" />
        ) : (
          <h3>{story.title}</h3>
        )}
        <span className="note-kind small">Your story · {items.length} {items.length === 1 ? "finding" : "findings"}</span>
      </div>
      <section className="note-yours" aria-label="Your introduction">
        <p className="note-label">Your notes</p>
        {draft ? (
          <textarea value={draft.notes} onChange={(ev) => editor.change("notes", ev.target.value)} rows={3} aria-label="Your introduction" />
        ) : (
          <p className="small">{story.notes || <span className="muted">No introduction yet.</span>}</p>
        )}
      </section>
      <div className="note-actions">
        {draft ? (
          <>
            <button type="button" className="btn btn-small btn-primary" onClick={editor.save}>Save</button>
            <button type="button" className="btn btn-small btn-secondary" onClick={editor.cancel}>Cancel</button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-small btn-secondary" onClick={editor.start}>Edit</button>
            {items.length > 0 && notebook.setPresentation && <button type="button" className="btn btn-small btn-primary"
              data-present-story={story.id}
              onClick={() => notebook.setPresentation({ id: story.id, title: story.title, notes: story.notes, items, index: 0 })}>
              Present story
            </button>}
            <button
              type="button"
              className="btn btn-small btn-secondary"
              disabled={!items.length}
              onClick={() => downloadText(`${slugify(story.title)}.md`, storyMarkdown(story, findings))}
            >
              Export (Markdown)
            </button>
            <button
              type="button"
              className="btn btn-small btn-link"
              onClick={() => notebook.removeStory(story.id)}
            >
              Delete story
            </button>
          </>
        )}
      </div>
      {items.length ? (
        <ol className="note-list">
          {items.map((f) => (
            <FindingItem
              key={f.id}
              f={f}
              stories={notebook.stories}
              inStory={story.id}
              notebook={notebook}
              onShow={onShow}
              onOpenEvidence={onOpenEvidence}
              onMove={(step) => notebook.moveInStory(story.id, f.id, step)}
            />
          ))}
        </ol>
      ) : (
        <p className="small muted">Add saved findings with “Add to story…” below.</p>
      )}
    </section>
  );
}

function NotebookStorage({ notebook }) {
  const { status, trash } = notebook;
  const input = useRef(null);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [reading, setReading] = useState(false);
  const conflict = status.problem === "conflict";
  const corrupt = status.problem === "corrupt";

  function download(original = false) {
    setFailure("");
    setNotice("");
    try {
      const file = original ? "original" : "backup";
      const date = new Date().toISOString().slice(0, 10);
      downloadText(`nisar-${file}-${date}.json`, original ? notebook.original : notebook.exportBackup(), "application/json");
      setNotice("Download started. Keep the file private. It includes your notes and locations.");
    } catch {
      setFailure("Download failed. Check your browser’s download settings and try again.");
    }
  }

  function readFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFailure("");
    setNotice("");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { count } = notebook.importBackup(reader.result);
        setNotice(count ? `Added ${count} ${count === 1 ? "item" : "items"}. Your existing work is unchanged.` : "Everything in this backup is already here.");
      } catch (error) {
        setFailure(`Import stopped. ${error.message} Your notebook is unchanged.`);
      }
    };
    reader.onerror = () => setFailure("Could not read this file. Try a different backup.");
    reader.onloadend = () => setReading(false);
    setReading(true);
    reader.readAsText(file);
  }

  function retry() {
    setFailure("");
    setNotice("");
    if (corrupt && !window.confirm("Replace the unreadable notebook with this tab’s copy? Download the original first if you need it.")) return;
    const result = corrupt ? notebook.recover() : notebook.retry();
    if (result.persisted) setNotice(conflict ? "Both copies are saved in this browser." : "Notebook saved in this browser.");
    else setFailure(result.warning);
  }

  return (
    <section className="notebook-storage" aria-label="Notebook storage">
      {status.warning ? (
        <div className="notebook-warning">
          <p role="alert">{status.warning}</p>
          <div className="note-actions">
            <button type="button" className="btn btn-small btn-secondary" onClick={retry}>
              {conflict ? "Merge copies" : corrupt ? "Replace unreadable copy" : "Retry storage"}
            </button>
            {corrupt && (
              <button type="button" className="btn btn-small btn-link" onClick={() => download(true)}>Download original</button>
            )}
            {conflict && (
              <button type="button" className="btn btn-small btn-link" onClick={() => {
                if (window.confirm("Discard this tab’s copy and load the browser copy? Export a backup first to keep your current work.")) {
                  const result = notebook.reload();
                  setFailure(result.warning ?? "");
                  setNotice("");
                }
              }}>Load browser copy</button>
            )}
          </div>
        </div>
      ) : (
        <p className="notebook-location"><HardDrive aria-hidden="true" size={15} />Stored in this browser only</p>
      )}
      <div className="note-actions">
        <button type="button" className="btn btn-small btn-secondary" onClick={() => download()}>
          <Download aria-hidden="true" size={14} /> Export backup
        </button>
        <button type="button" className="btn btn-small btn-secondary" disabled={reading} onClick={() => input.current.click()}>
          <Upload aria-hidden="true" size={14} /> {reading ? "Reading…" : "Import backup"}
        </button>
        <input hidden ref={input} aria-label="Notebook backup file" type="file" accept=".json,application/json" onChange={readFile} />
      </div>
      <p className="muted">A backup includes notes, locations and deleted items. Import keeps both versions of changed entries.</p>
      {notice && <p role="status">{notice}</p>}
      {failure && failure !== status.warning && <p role="alert" className="error">{failure}</p>}
      {!!trash.length && (
        <div className="notebook-trash">
          <div role="status">
            <span>Deleted “{trash[0].title}”</span>
            <button type="button" className="btn btn-small btn-link" onClick={() => notebook.restore(trash[0])}>Undo</button>
          </div>
          <details>
            <summary>Deleted items ({trash.length})</summary>
            <ul>
              {trash.map((item) => (
                <li key={(item.findingIds ? "s" : "f") + item.id}>
                  <span>{item.title} <small className="muted">{item.findingIds ? "Story" : "Finding"} · {fmt(item.deletedAt)}</small></span>
                  <button type="button" aria-label={`Restore ${item.title}`} className="btn btn-small btn-secondary" onClick={() => notebook.restore(item)}>
                    <ArchiveRestore aria-hidden="true" size={14} /> Restore
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-small btn-link" onClick={() => {
              if (window.confirm("Permanently remove every deleted item? This cannot be undone.")) notebook.emptyTrash();
            }}>Empty deleted items</button>
          </details>
        </div>
      )}
    </section>
  );
}

/**
 * My findings: what the viewer saved and wrote, and the stories they
 * build from it. Separate from the curated stories, and labeled so the
 * viewer's notes are never mistaken for the app's analysis.
 */
export default function NotebookPanel({ notebook, onShow, onOpenEvidence }) {
  const [newTitle, setNewTitle] = useState("");
  const [shown, setShown] = useState(20);
  const { findings, stories } = notebook;
  const create = (ev) => {
    ev.preventDefault();
    notebook.createStory(newTitle.trim() || "Untitled story");
    setNewTitle("");
  };
  return (
    <section className="notebook" aria-label="My findings" data-tour="notebook">
      <NotebookStorage notebook={notebook} />

      <h2 className="findings-heading">Your stories</h2>
      {stories.map((s) => (
        <UserStory key={s.id} story={s} findings={findings} notebook={notebook} onShow={onShow} onOpenEvidence={onOpenEvidence} />
      ))}
      <form className="notebook-new" onSubmit={create}>
        <input
          value={newTitle}
          onChange={(ev) => setNewTitle(ev.target.value)}
          placeholder="New story title"
          aria-label="New story title"
          maxLength={140}
        />
        <button type="submit" className="btn btn-small btn-secondary">Start a story</button>
      </form>

      <h2 className="findings-heading">Saved findings</h2>
      {findings.length ? (
        <ul className="note-list">
          {findings.slice(0, shown).map((f) => (
            <FindingItem
              key={f.id}
              f={f}
              stories={stories}
              inStory={null}
              notebook={notebook}
              onShow={onShow}
              onOpenEvidence={onOpenEvidence}
            />
          ))}
        </ul>
      ) : (
        <p className="small muted">
          Nothing saved yet. Open a place and press <strong>Save view</strong> above the map, or save a story
          from <strong>Story options</strong>.
        </p>
      )}
      {findings.length > shown && (
        <button type="button" className="btn btn-small btn-link" onClick={() => setShown(shown + 20)}>
          Show more findings ({findings.length - shown} remaining)
        </button>
      )}
    </section>
  );
}
