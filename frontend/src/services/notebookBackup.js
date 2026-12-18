/** The portable format includes notes, evidence, story order and recoverable items. */
import { validInvestigationView } from "../workspace/investigation.js";

const FORMAT = "nisar.notebook";
const VERSION = 1;
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string";
const optionalText = (value) => value == null || text(value);
const date = (value) => value == null || (text(value) && /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(value)
  && Number.isFinite(Date.parse(value)) && Number.isFinite(Date.parse(value.slice(0, 10)))
  && new Date(value.slice(0, 10)).toISOString().startsWith(value.slice(0, 10)));

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function validRecord(item) {
  return object(item) && text(item.id) && item.id.trim() && item.id !== "__new__"
    && text(item.title) && optionalText(item.notes)
    && [item.createdAt, item.updatedAt, item.deletedAt].every(date);
}

export function validFinding(f, { archived = false } = {}) {
  if (!validRecord(f) || !["moment", "view", "market"].includes(f.kind)) return false;
  if (f.kind === "market") {
    const m=f.market;
    if(!object(m) || !text(m.search) || m.search.length>2200 || !text(m.id)
      || !m.snapshot || !date(m.snapshot) || !date(m.last) || !optionalText(m.pass)
      || (m.price!=null && !Number.isFinite(m.price)) || f.view!=null || f.source!=null) return false;
    if (m.releases != null && (!object(m.releases) || !Object.values(m.releases).every(v =>
      text(v) && /^\d{4}-\d{2}(-\d{2})?$/.test(v)))) return false;
    const params=new URLSearchParams(m.search);
    if (params.get("mode") !== "markets") return false;
    if (params.has("commodity")) {
      if (!/^[a-z]{2,18}$/.test(m.id) || params.get("commodity") !== m.id) return false;
    } else {
      // Standalone research is keyed by the series itself, with no benchmark snapshot.
      if (params.get("space") !== "research" || params.get("desk") !== "markets"
        || params.get("focus") !== m.id || !/^[A-Z][A-Z0-9-]{1,17}$/.test(m.id)
        || m.price != null || m.last != null || m.pass != null || m.releases != null) return false;
    }
  }
  if (f.kind === "moment" || f.source != null) {
    const s = f.source;
    if (!object(s) || !text(s.slug) || !/^[a-z0-9_-]+$/i.test(s.slug) || !optionalText(s.story)
      || (s.moment != null && (!Number.isSafeInteger(s.moment) || s.moment < 0))) return false;
  }
  if (f.kind === "view" || f.view != null) {
    const v = f.view;
    // A historical line may exceed today's computation limits. Keep its
    // evidence readable and portable while checking every coordinate.
    if (!validInvestigationView(v, { allowOutOfRangeLine: archived })) return false;
  }
  if (f.evidence == null) return true;
  const e = f.evidence;
  return object(e) && [e.start, e.end, e.date, e.capturedAt].every(date)
    && [e.label, e.caption, e.mode, e.footprint, e.source, e.quality, e.granule, e.frame, e.correction,
      e.reference, e.comparisonNote, e.readings, e.background].every(optionalText)
    && [e.passes, e.coverage, e.display].every((value) => optionalText(value) || Number.isFinite(value))
    && (e.limits == null || (Array.isArray(e.limits) && e.limits.every(text)));
}

/** Local recovery only. Keep intact rows available for export while the
 * original bytes remain protected. Imports are always all-or-nothing. */
export function salvageNotebook(raw) {
  const findings = new Map();
  const stories = new Map();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { findings: [], stories: [] };
  }
  for (const f of Array.isArray(data?.findings) ? data.findings : []) {
    if (validFinding(f, { archived: true }) && !findings.has(f.id)) findings.set(f.id, f);
  }
  for (const s of Array.isArray(data?.stories) ? data.stories : []) {
    if (!validRecord(s) || stories.has(s.id) || !Array.isArray(s.findingIds)) continue;
    const findingIds = [...new Set(s.findingIds.filter((id) => findings.has(id)))];
    stories.set(s.id, { ...s, findingIds });
  }
  return { findings: [...findings.values()], stories: [...stories.values()] };
}

/** Reject the entire import on a bad record. Dropping references loses story order. */
export function parseNotebook(raw, { backup = false } = {}) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  check(object(data), "Expected a notebook.");
  if (backup) {
    check(data.format === FORMAT && data.version === VERSION, "Choose a NISAR notebook backup, version 1.");
  }
  const { findings, stories = backup ? undefined : [] } = data;
  check(Array.isArray(findings) && Array.isArray(stories), "Missing notebook findings or stories.");
  const ids = new Set();
  const storyIds = new Set();
  for (const f of findings) {
    check(validFinding(f, { archived: true }) && !ids.has(f.id), "Invalid or duplicate finding in the notebook.");
    ids.add(f.id);
  }
  for (const s of stories) {
    check(validRecord(s) && !storyIds.has(s.id) && Array.isArray(s.findingIds), "Invalid or duplicate story in the notebook.");
    check(s.findingIds.every((id) => ids.has(id)) && new Set(s.findingIds).size === s.findingIds.length,
      "A story contains a missing or repeated finding.");
    storyIds.add(s.id);
  }
  return { findings, stories };
}

export function backupText(data) {
  return JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), ...data });
}

// Preserve both versions of edited notes. Use the same suffix for subsequent
// imports of a previous collision so repeated imports don't multiply copies.
function mergeRows(existing, incoming) {
  const byId = new Map(existing.map((row) => [row.id, row]));
  const remap = new Map();
  const added = [];
  for (const row of incoming) {
    let id = row.id;
    let index = 1;
    while (byId.has(id) && JSON.stringify(byId.get(id)) !== JSON.stringify({ ...row, id })) {
      id = row.id + "-copy-" + index++;
    }
    remap.set(row.id, id);
    if (byId.has(id)) continue;
    const item = { ...row, id };
    byId.set(id, item);
    added.push(item);
  }
  return { rows: [...added, ...existing], remap };
}

export function mergeNotebooks(existing, incoming) {
  const { rows: findings, remap } = mergeRows(existing.findings, incoming.findings);
  const stories = mergeRows(existing.stories, incoming.stories.map((s) => ({
    ...s, findingIds: s.findingIds.map((id) => remap.get(id)),
  }))).rows;
  return { findings, stories };
}
