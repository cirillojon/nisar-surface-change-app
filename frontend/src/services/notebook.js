import { marketLink } from "./marketLink.js";
/* My findings: what a viewer saves and writes, kept in this browser.
 *
 * Three kinds of finding:
 *   - "market": saved market filters, camera and dated evidence.
 *   - "moment": a curated story's moment ({ slug, moment }); its evidence
 *     card is rebuilt from the API, so it never goes stale.
 *   - "view": whatever was on the map (a study site on a date and layer, a
 *     gallery place, a drawn area or line).
 *
 * Each finding keeps the viewer's own `title` and `notes` apart from an
 * `evidence` snapshot of what the app showed when it was saved (values,
 * dates, passes, coverage, mode, sources). Notes are the viewer's
 * interpretation; evidence is the app's. User stories are ordered lists of
 * findings with the viewer's own title and notes.
 *
 * Older versions saved only story references under `nisar.findings.v1`;
 * those are read once into the notebook and left where they were.
 * A write is only called saved once it can be read back. Keep the full
 * working copy in this tab until persistence or explicit recovery. */
import { useCallback, useEffect, useRef, useState } from "react";
import { investigationLink } from "../workspace/investigation.js";
import { workspaceParams } from "../workspace/navigation.js";
import { backupText, mergeNotebooks, parseNotebook, salvageNotebook, validFinding } from "./notebookBackup.js";

const KEY = "nisar.notebook.v1";
const LEGACY_KEY = "nisar.findings.v1";
const EVENT = "nisar-notebook-change";

export const findingKey = (f) => `${f.slug}/${f.moment ?? ""}`;

const now = () => new Date().toISOString();
const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const EMPTY = { findings: [], stories: [] };

function fromLegacy(rows) {
  const at = now();
  return rows
    .filter((r) => r && typeof r.slug === "string")
    .map((r) => ({
      id: newId("f"),
      kind: "moment",
      title: r.title ?? r.slug,
      notes: "",
      createdAt: at,
      updatedAt: at,
      source: { slug: r.slug, moment: r.moment ?? null },
      evidence: { label: r.label ?? null },
    }));
}

const WARNINGS = {
  blocked: "This browser blocked storage. Changes are in this tab only.",
  full: "Browser storage is full. Changes are in this tab only.",
  failed: "Saving could not be verified. Keep this tab open and export a backup.",
  conflict: "Another tab changed the notebook. Your copy is still here. Merge to keep both versions.",
  corrupt: "Some data could not be read. Only recovered items are shown. The original is untouched. New changes stay in this tab.",
};

// Retain a failed write across navigation within the app, even if no
// workspace is mounted when the user comes back.
let pending = null;

function snapshot(data, raw, problem = null, dirty = false) {
  return { data, raw, problem, dirty, warning: WARNINGS[problem] ?? null };
}

function persist(previous, data) {
  const failed = (problem) => snapshot(data, previous.raw, problem, true);
  if (previous.problem === "corrupt") return { ...failed("corrupt"), original: previous.original };
  let raw;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return failed("blocked");
  }
  const next = JSON.stringify(data);
  // Compare against the exact copy we edited, including when a storage
  // event hasn't reached us yet. Verify also after a successful setItem.
  if (raw === next) return snapshot(data, next);
  if (raw !== (previous.raw ?? null)) return failed("conflict");
  try {
    window.localStorage.setItem(KEY, next);
    const confirmed = window.localStorage.getItem(KEY);
    if (confirmed !== next) return failed(confirmed === raw ? "failed" : "conflict");
    return snapshot(data, next);
  } catch (error) {
    if (error?.name === "QuotaExceededError") return failed("full");
    return failed(error?.name === "SecurityError" ? "blocked" : "failed");
  }
}

function load() {
  let raw;
  let legacy;
  try {
    raw = window.localStorage.getItem(KEY);
    if (raw === null) legacy = window.localStorage.getItem(LEGACY_KEY);
  } catch {
    return snapshot(EMPTY, undefined, "blocked");
  }
  try {
    if (raw !== null) return snapshot(parseNotebook(raw), raw);
    if (!legacy) return snapshot(EMPTY, null);
    const rows = JSON.parse(legacy);
    if (!Array.isArray(rows)) throw new Error();
    const data = { findings: fromLegacy(rows), stories: [] };
    if (data.findings.length !== rows.length || !data.findings.every(validFinding)) throw new Error();
    if (data.findings.length) return persist(snapshot(EMPTY, null), data);
    return snapshot(EMPTY, null);
  } catch {
    return { ...snapshot(salvageNotebook(raw), raw, "corrupt"), original: raw ?? legacy };
  }
}

const active = (row) => !row.deletedAt;

function visible(data) {
  const findings = data.findings.filter(active);
  const ids = new Set(findings.map((f) => f.id));
  return {
    findings,
    stories: data.stories.filter(active).map((s) => ({ ...s, findingIds: s.findingIds.filter((id) => ids.has(id)) })),
  };
}

export function readNotebook() {
  return visible((pending ?? load()).data);
}

function warnOnClose(event) {
  event.preventDefault();
  event.returnValue = true;
}

function publish(next) {
  pending = next.dirty ? next : null;
  if (pending) window.addEventListener("beforeunload", warnOnClose);
  else window.removeEventListener("beforeunload", warnOnClose);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
  return { persisted: !next.problem, warning: next.warning };
}

/** Is this curated story moment already saved? */
export const savesMoment = (finding, ref) =>
  finding.kind === "moment" && finding.source?.slug === ref.slug && (finding.source?.moment ?? null) === (ref.moment ?? null);

function storyRecord(title, at, notes = "") {
  return { id: newId("s"), title: title || "Untitled story", notes, findingIds: [], createdAt: at, updatedAt: at };
}

/** The notebook and everything that changes it. */
export function useNotebook() {
  const [state, setState] = useState(() => pending ?? load());
  const latest = useRef(state);
  useEffect(() => {
    const onChange = (e) => {
      latest.current = e.detail;
      setState(e.detail);
    };
    const onStorage = (e) => {
      if (e.key !== KEY && e.key !== null) return;
      const local = latest.current;
      if (e.newValue === local.raw && e.key === KEY) return;
      // Don't replace an open editor or a temporary copy on another tab's save.
      if (local.dirty || local.data.findings.length || local.data.stories.length) {
        publish(snapshot(local.data, local.raw, "conflict", true));
      } else {
        publish(load());
      }
    };
    window.addEventListener(EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const change = useCallback((fn) => {
    const current = latest.current;
    return publish(persist(current, fn(current.data)));
  }, []);

  const commitFinding = useCallback((finding, { storyId = null, newStory = null } = {}) => {
    const at = now();
    const id = newId("f");
    const story = newStory ? storyRecord(newStory, at) : null;
    const entry = { ...finding, id, createdAt: at, updatedAt: at };
    if (!validFinding(entry)) {
      return { id: null, warning: "This view could not be saved. Check the location and dates, then try again." };
    }
    if (storyId && !latest.current.data.stories.some((s) => active(s) && s.id === storyId)) {
      return { id: null, warning: "That story is no longer available. Choose a different story." };
    }
    const result = change((d) => ({
      findings: [entry, ...d.findings],
      stories: story
        ? [{ ...story, findingIds: [id] }, ...d.stories]
        : d.stories.map((s) => s.id === storyId ? { ...s, findingIds: [...s.findingIds, id], updatedAt: at } : s),
    }));
    return { id, ...result };
  }, [change]);

  const saveFinding = useCallback((finding, options) => commitFinding(finding, options).id, [commitFinding]);

  const updateFinding = useCallback((id, patch) => change((d) => ({
    ...d,
    findings: d.findings.map((f) => f.id === id ? { ...f, ...patch, id, updatedAt: now() } : f),
  })), [change]);

  const createStory = useCallback((title, notes) => {
    const story = storyRecord(title, now(), notes);
    change((d) => ({ ...d, stories: [story, ...d.stories] }));
    return story.id;
  }, [change]);

  const updateStory = useCallback((id, patch) => change((d) => ({
    ...d,
    stories: d.stories.map((s) => s.id === id ? { ...s, ...patch, id, updatedAt: now() } : s),
  })), [change]);

  const editOrder = (storyId, edit) => change((d) => ({
    ...d,
    stories: d.stories.map((s) => s.id === storyId
      ? { ...s, findingIds: edit(s.findingIds, d.findings), updatedAt: now() } : s),
  }));

  const moveInStory = (storyId, findingId, step) => editOrder(storyId, (order, rows) => {
    const ids = new Set(rows.filter(active).map((f) => f.id));
    const shown = order.filter((id) => ids.has(id));
    const other = shown[shown.indexOf(findingId) + step];
    if (!other) return order;
    return order.map((id) => id === findingId ? other : id === other ? findingId : id);
  });

  const retry = () => {
    const current = latest.current;
    if (!current.dirty) return publish(load());
    if (current.problem !== "conflict") return publish(persist(current, current.data));
    const disk = load();
    if (disk.problem) return { persisted: false, warning: disk.warning };
    return publish(persist(disk, mergeNotebooks(disk.data, current.data)));
  };

  const recover = () => {
    // Only replace the exact unreadable bytes the user chose to reset.
    const current = latest.current;
    if (current.problem !== "corrupt") return;
    return publish(persist({ ...current, problem: null }, current.data));
  };

  const importBackup = (text) => {
    const incoming = parseNotebook(text, { backup: true });
    const current = latest.current.data;
    const combined = mergeNotebooks(current, incoming);
    const count = combined.findings.length + combined.stories.length - current.findings.length - current.stories.length;
    return { count, ...change(() => combined) };
  };

  const emptyTrash = () => change(visible);
  const { findings, stories } = visible(state.data);
  const trash = [...state.data.findings, ...state.data.stories].filter((row) => row.deletedAt)
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

  return {
    findings, stories, trash,
    status: { problem: state.problem, warning: state.warning, dirty: state.dirty },
    original: state.problem === "corrupt" ? state.original ?? state.raw : null,
    retry, recover, importBackup,
    exportBackup: () => backupText(latest.current.data),
    reload: () => {
      const disk = load();
      if (disk.problem) return { persisted: false, warning: disk.warning };
      return publish(disk);
    },
    commitFinding, saveFinding, updateFinding, createStory, updateStory,
    removeFinding: (id) => updateFinding(id, { deletedAt: now() }),
    removeStory: (id) => updateStory(id, { deletedAt: now() }),
    restore: (item) => (item.findingIds ? updateStory : updateFinding)(item.id, { deletedAt: null }),
    emptyTrash,
    addToStory: (storyId, id) => editOrder(storyId, (order) => order.includes(id) ? order : [...order, id]),
    removeFromStory: (storyId, id) => editOrder(storyId, (order) => order.filter((x) => x !== id)),
    moveInStory,
    isSaved: (ref) => findings.some((f) => savesMoment(f, ref)),
  };
}

// ── Sharing ──────────────────────────────────────────────────────────

/** Older gallery entries kept the two dates only in their evidence snapshot. */
export function savedPlaceParams({ view, evidence }, finding = null) {
  const from = view.from ?? evidence?.start;
  const to = view.to ?? evidence?.end;
  return workspaceParams({
    mode: view.mode ?? "investigate",
    place: view.place,
    date: to,
    comparison: from && to ? { from, to, layer: view.layer } : null,
    finding,
  });
}

/** A link that puts a saved finding back on the map (where the URL can say it). */
export function findingLink(finding, origin = window.location.origin) {
  if (finding.kind === "market") return origin + marketLink(finding.market.search);
  const v = finding.view ?? {};
  // Keep short gallery URLs when the comparison describes the whole view.
  const detailed = v.camera || v.basemap || v.bbox || v.line || v.catalog || (v.site && v.layer)
    || v.mapView === "3d" || (v.opacity != null && v.opacity !== 0.85) || v.removeShift === false || v.evidenceOpen === false;
  if (finding.kind === "view" && detailed) return investigationLink(finding, { origin });
  if (v.place) {
    const card = finding.kind === "moment" ? finding.source : null;
    return `${origin}/workspace?${new URLSearchParams(savedPlaceParams(finding, card))}`;
  }
  if (finding.kind === "moment" && finding.source?.slug) {
    const m = finding.source.moment;
    return `${origin}/workspace?mode=stories&finding=${encodeURIComponent(finding.source.slug)}${m != null ? `:${m}` : ""}`;
  }
  const params = new URLSearchParams({ mode: v.mode ?? "investigate" });
  if (v.site) {
    params.set("site", v.site);
    if (v.date) params.set("date", v.date);
  } else {
    return null; // a drawn area or line: the notes and evidence say where
  }
  return `${origin}/workspace?${params}`;
}

const bullet = (label, value) => (value == null || value === "" ? null : `- ${label}: ${value}`);

function evidenceLines(e = {}, view = {}) {
  return [
    bullet("Place", view.name),
    bullet("Values", e.readings),
    bullet("Comparison", e.comparisonNote),
    bullet("Reference pass", e.reference),
    bullet("Measurement", e.label && e.display ? `${e.label}: ${e.display}` : e.display ?? e.label),
    bullet("What the app showed", e.caption),
    bullet("Dates", e.start && e.end && e.start !== e.end ? `${e.start} to ${e.end}` : e.date ?? e.start),
    bullet("Map layer", view.layerLabel),
    bullet("Area", view.bbox ? `[${view.bbox.join(", ")}] (lon/lat)` : null),
    bullet("Line", view.line ? view.line.map(([lon, lat]) => `${lat.toFixed(4)}, ${lon.toFixed(4)}`).join(" → ") : null),
    bullet("Passes", e.passes),
    bullet("Box imaged on this pass", e.coverage != null ? `${e.coverage}%` : null),
    bullet("Acquisition mode", e.mode),
    bullet("Compared over", e.footprint),
    bullet("Quality", e.quality),
    bullet("Granule", e.granule),
    bullet("Source", e.source),
    ...(e.limits ?? []).map((l) => `- Limit: ${l}`),
  ].filter(Boolean);
}

/** A user story as Markdown, the viewer's words clearly apart from the app's evidence. */
export function storyMarkdown(story, findings, { origin = window.location.origin, today = new Date() } = {}) {
  const byId = new Map(findings.map((f) => [f.id, f]));
  const lines = [
    `# ${story.title}`,
    "",
    `_A story written in the NISAR Surface Change Explorer, ${today.toISOString().slice(0, 10)}. ` +
      "Sections marked “Your notes” are the author's interpretation. Sections marked “From the data” " +
      "were generated by the app from NASA/ISRO NISAR data and public sources; they are not tested causes._",
    "",
  ];
  if (story.notes?.trim()) lines.push("## Your notes", "", story.notes.trim(), "");
  story.findingIds.map((id) => byId.get(id)).filter(Boolean).forEach((f, i) => {
    lines.push(`## ${i + 1}. ${f.title}`, "");
    lines.push("**Your notes**", "", f.notes?.trim() ? f.notes.trim() : "_(none)_", "");
    lines.push("**From the data (generated by the app)**", "", ...evidenceLines(f.evidence, f.view), "");
    const link = findingLink(f, origin);
    if (link) lines.push(`[Open in the workspace](${link})`, "");
  });
  return lines.join("\n");
}

export function downloadText(name, text, type = "text/markdown") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export const slugify = (text) => (text || "story").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "story";
