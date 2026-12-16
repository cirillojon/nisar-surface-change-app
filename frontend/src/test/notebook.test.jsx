import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import NotebookPanel from "../components/NotebookPanel.jsx";
import SaveFindingDialog from "../components/SaveFindingDialog.jsx";
import { findingLink, readNotebook, useNotebook } from "../services/notebook.js";
import SaveToast from "../workspace/components/SaveToast.jsx";
import { readInvestigation } from "../workspace/investigation.js";

const KEY = "nisar.notebook.v1";
const draft = {
  kind: "view", title: "Delta", notes: "Check gauge",
  view: { site: "delta", date: "2026-02-01", layer: "hh" },
  evidence: { display: "4 dB", date: "2026-02-01" },
};
const storage = window.localStorage;
const mockStorage = (method) => vi.spyOn(Object.hasOwn(storage, method) ? storage : Object.getPrototypeOf(storage), method);

afterEach(() => {
  vi.restoreAllMocks();
  storage.clear();
  const { result } = renderHook(useNotebook);
  act(() => result.current.reload());
  cleanup();
});

it("retains the oldest finding and its story beyond 200 entries", () => {
  const { result } = renderHook(useNotebook);
  let first;
  act(() => {
    first = result.current.commitFinding(draft, { newStory: "Year one" });
    for (let i = 1; i <= 201; i++) result.current.saveFinding({ ...draft, title: String(i) });
  });
  expect(first.persisted).toBe(true);
  const data = readNotebook();
  expect(data.findings).toHaveLength(202);
  expect(data.findings.at(-1).id).toBe(first.id);
  expect(data.stories[0].findingIds).toEqual([first.id]);
});

it("keeps all writes in memory while full and retries the whole notebook after remount", () => {
  const { result, unmount } = renderHook(useNotebook);
  const write = mockStorage("setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
  let commit;
  act(() => {
    commit = result.current.commitFinding(draft, { newStory: "Field work" });
    result.current.saveFinding({ ...draft, title: "Later" });
  });
  expect(commit).toMatchObject({ persisted: false, warning: expect.stringContaining("full") });
  expect(storage.getItem(KEY)).toBeNull();
  expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false);
  unmount();
  const { result: next } = renderHook(useNotebook);
  expect(next.current.findings).toHaveLength(2);
  write.mockRestore();
  act(() => next.current.retry());
  expect(next.current.status.warning).toBeNull();
  expect(JSON.parse(storage.getItem(KEY)).stories[0].findingIds).toEqual([commit.id]);
  expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
});

it("recovers from unavailable reads, including reads that fail during a save", () => {
  const read = mockStorage("getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  const { result } = renderHook(useNotebook);
  expect(result.current.status.problem).toBe("blocked");
  act(() => result.current.saveFinding(draft));
  read.mockRestore();
  act(() => result.current.retry());
  expect(result.current.status.dirty).toBe(false);
  expect(readNotebook().findings[0].notes).toBe("Check gauge");
});

it("does not call a dropped write saved and warns in the toast", () => {
  const { result } = renderHook(useNotebook);
  mockStorage("setItem").mockImplementation(() => {});
  let saved;
  act(() => { saved = result.current.commitFinding(draft); });
  expect(saved.persisted).toBe(false);
  render(<SaveToast title={{ ...saved, title: draft.title }} />);
  expect(screen.getByRole("alert")).toHaveTextContent("could not be verified");
  expect(screen.queryByText(/Saved “/)).toBeNull();
});

it("detects stale writes even before storage events and merges both edited versions with their stories", () => {
  const { result } = renderHook(useNotebook);
  act(() => result.current.commitFinding(draft, { newStory: "Sequence" }));
  const other = JSON.parse(storage.getItem(KEY));
  other.findings[0].notes = "Other tab";
  storage.setItem(KEY, JSON.stringify(other));
  act(() => result.current.updateFinding(other.findings[0].id, { notes: "Here" }));
  expect(result.current.status.problem).toBe("conflict");
  expect(JSON.parse(storage.getItem(KEY))).toEqual(other);
  act(() => result.current.retry());
  const { stories, findings } = readNotebook();
  expect(stories.map((s) => findings.find((f) => f.id === s.findingIds[0]).notes)).toEqual(["Here", "Other tab"]);
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: null })));
  expect(result.current.status.problem).toBe("conflict");
  expect(result.current.findings).toHaveLength(2);
});

it("leaves unreadable storage untouched until explicit recovery", () => {
  storage.setItem(KEY, "broken-json");
  const { result } = renderHook(useNotebook);
  act(() => result.current.saveFinding(draft));
  expect(result.current.original).toBe("broken-json");
  expect(storage.getItem(KEY)).toBe("broken-json");
  act(() => result.current.recover());
  expect(JSON.parse(storage.getItem(KEY)).findings[0].title).toBe("Delta");
});

it("rescues good rows from a damaged local notebook without silently rewriting the original", () => {
  const raw = JSON.stringify({
    findings: [{ ...draft, id: "ok" }, { id: "damaged", view: "bad" }],
    stories: [{ id: "field", title: "Study", findingIds: ["ok", "damaged"] }],
  });
  storage.setItem(KEY, raw);
  const { result } = renderHook(useNotebook);
  expect(result.current.status.problem).toBe("corrupt");
  expect(result.current.findings).toHaveLength(1);
  expect(result.current.stories[0].findingIds).toEqual(["ok"]);
  expect(result.current.original).toBe(raw);
  expect(JSON.parse(result.current.exportBackup()).findings[0].notes).toBe("Check gauge");
  expect(storage.getItem(KEY)).toBe(raw);
});

it("round trips deleted items and original positions, and repeat imports do not create duplicates", () => {
  const { result } = renderHook(useNotebook);
  let one, two, story;
  act(() => {
    story = result.current.createStory("Field study");
    one = result.current.saveFinding(draft, { storyId: story });
    two = result.current.saveFinding(draft, { storyId: story });
    result.current.removeFinding(one);
    result.current.removeStory(story);
  });
  const backup = result.current.exportBackup();
  storage.clear();
  act(() => {
    result.current.reload();
    result.current.importBackup(backup);
    expect(result.current.importBackup(backup).count).toBe(0);
  });
  expect(result.current.trash).toHaveLength(2);
  act(() => result.current.trash.forEach(result.current.restore));
  expect(readNotebook().stories[0].findingIds).toEqual([one, two]);
  act(() => {
    result.current.removeFinding(two);
    result.current.emptyTrash();
  });
  expect(readNotebook().stories[0].findingIds).toEqual([one]);
  expect(result.current.trash).toHaveLength(0);
});

it("rejects malformed records, dates, references, coordinates and incompatible versions atomically", () => {
  const { result } = renderHook(useNotebook);
  act(() => result.current.commitFinding(draft, { newStory: "Field" }));
  const original = storage.getItem(KEY);
  const backup = JSON.parse(result.current.exportBackup());
  const [row] = backup.findings;
  for (const file of [
    "invalid", { ...backup, version: 2 }, { ...backup, findings: [row, row] },
    { ...backup, findings: [{ ...row, evidence: { date: "oops" } }] },
    { ...backup, findings: [{ ...row, view: { line: [[0, 0], [3, 100]] } }] },
    { ...backup, findings: [{ ...row, title: {} }] },
    { ...backup, stories: [{ ...backup.stories[0], findingIds: ["unknown"] }] },
  ]) {
    expect(() => result.current.importBackup(JSON.stringify(file))).toThrow();
  }
  expect(storage.getItem(KEY)).toBe(original);
});

it("copies investigation evidence without the notebook's private notes", () => {
  const link = findingLink(draft);
  const { snapshot } = readInvestigation(new URL(link).hash);
  expect(snapshot.view).toEqual(draft.view);
  expect(JSON.stringify(snapshot)).not.toContain(draft.notes);
});

it("preserves legacy long lines without offering an unusable profile link", () => {
  const row = { ...draft, id: "old", view: { line: [[0, 0], [2, 0]] } };
  storage.setItem(KEY, JSON.stringify({ findings: [row] }));
  const { result } = renderHook(useNotebook);
  expect(result.current.status.problem).toBeNull();
  expect(result.current.findings[0]).toEqual(row);
  expect(findingLink(row)).toBeNull();
  expect(() => act(() => result.current.importBackup(result.current.exportBackup()))).not.toThrow();
});

function Notebook() {
  return <NotebookPanel notebook={useNotebook()} />;
}

it("imports via the file picker, offers undo, and surfaces failed imports", async () => {
  const { result } = renderHook(useNotebook);
  act(() => result.current.saveFinding(draft));
  const json = result.current.exportBackup();
  storage.clear();
  render(<Notebook />);
  const select = (text) => fireEvent.change(screen.getByLabelText("Notebook backup file"), {
    target: { files: [new File([text], "backup.json", { type: "application/json" })] },
  });
  select(json);
  expect(await screen.findByText("Delta")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(screen.queryByRole("button", { name: "Show on map" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByText("Delta")).toBeVisible();
  select("bad JSON");
  expect(await screen.findByRole("alert")).toHaveTextContent("Import stopped");
  expect(screen.getByText("Delta")).toBeVisible();
});

it("keeps entered notes in the save dialog when the selected story disappeared", () => {
  render(<SaveFindingDialog draft={draft} onCancel={() => {}} onSave={() => ({ id: null, warning: "Story unavailable" })} />);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Story unavailable");
  expect(screen.getByRole("textbox", { name: /Your notes/ })).toHaveValue(draft.notes);
});
