import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "./render.jsx";
import { captureFraming } from "../workspace/drafts.js";
import { investigationLink, readInvestigation, validInvestigationView } from "../workspace/investigation.js";
import { InvestigationShare } from "../workspace/components/InvestigationShare.jsx";
import StoryPresentation from "../workspace/components/StoryPresentation.jsx";
import { recordMap } from "../workspace/state/useInvestigationHistory.js";

afterEach(cleanup);
const from = "2026-07-14";
const to = "2026-11-11";
const view = { site: "delta", date: to, layer: "water", mapView: "2d", camera: [91, 25, 10] };
const site = {
  product: "GCOV", story_metric: "water_pct", footprint: { status: "ok", pct_of_box: 83.1 },
  scenes: [{ date: from, mode: "HH", quality: "provisional" }, { date: to, mode: "HH", quality: "validated" }],
  observations: [from, to].map((observed_on, i) => ({ observed_on, value: i ? 13.7 : 53.3, metric: "water_pct", unit: "%" })),
};
const ws = {
  refs: { cameraRef: { current: () => view.camera } },
  v: { site, activeStory: true, storyDetail: { saw: { moments: [{ stat: "change", start: from, end: to }] } } },
};
const draft = { kind: "view", view: { ...view, camera: undefined }, evidence: { display: "13.7%" } };
const read = (url) => readInvestigation(new URL(url).hash).snapshot;

describe("camera and shared snapshots", () => {
  it("carries the visible story image separately from the two result dates", () => {
    const pair = { ...view, from, to, previewDate: from };
    expect(read(investigationLink({ view: pair })).view).toEqual(pair);
    expect(validInvestigationView({ ...view, previewDate: from })).toBe(false);
    expect(validInvestigationView({ ...pair, previewDate: "2026-99-99" })).toBe(false);
    expect(validInvestigationView({ ...pair, inspection: { mode: "swipe" } })).toBe(false);
  });

  it("keeps the first image when saving the matching story moment", () => {
    const state = { ...ws, sel: { previewDate: from }, ui: { basemap: "labels" } };
    const moment = { ...draft, kind: "moment", view: { ...view, from, to } };
    expect(captureFraming(state, moment).view).toMatchObject({ previewDate: from, from, to });
    const other = { ...moment, view: { ...moment.view, from: "2026-06-02" } };
    expect(captureFraming(state, other).view.previewDate).toBeUndefined();
  });

  it("uses the story dates and reports the actual difference with provenance", () => {
    const saved = captureFraming(ws, draft);
    expect(read(investigationLink(saved))).toMatchObject({
      view: { ...view, from, to },
      evidence: {
        display: "-39.6 percentage points", readings: "2026-07-14 · 53.3% → 2026-11-11 · 13.7%",
        quality: "validated", reference: expect.stringContaining("provisional"), footprint: expect.stringContaining("83.1%"),
      },
    });
    expect(draft.evidence.display).toBe("13.7%");
    expect(draft.view.camera).toBeUndefined();
  });

  it("shows the pair and viewed image up front, keeping source metadata available", () => {
    const saved = captureFraming(ws, draft);
    saved.view.previewDate = from;
    saved.evidence.source = "NASA/ISRO";
    render(<InvestigationShare draft={saved} onClose={vi.fn()} />);
    expect(screen.getByText(saved.evidence.readings)).toBeVisible();
    expect(screen.getByText("Image on map · " + from)).toBeVisible();
    expect(screen.getByText(/Reference · .*provisional/)).toBeVisible();
    expect(screen.getByText(/validated/)).toBeVisible();
    expect(screen.getByText("NASA/ISRO")).not.toBeVisible();
    fireEvent.click(screen.getByText(/Map settings, sources/));
    expect(screen.getByText("NASA/ISRO")).toBeVisible();
    expect(read(screen.getByLabelText("Investigation link").value).view.previewDate).toBe(from);
  });

  it("identifies a different image from the same pair as a selection change", () => {
    const live = captureFraming(ws, draft);
    const saved = { ...live, view: { ...live.view, previewDate: from } };
    render(<InvestigationShare draft={saved} live={live} received onClose={vi.fn()} />);
    expect(screen.getByText(/map selection differs/)).toBeVisible();
    expect(screen.queryByText(/Live data differs/)).not.toBeInTheDocument();
  });

  it("does not publish a numerical difference across modes", () => {
    const mixed = { ...site, scenes: [{ ...site.scenes[0], mode: "VV" }, site.scenes[1]] };
    const saved = captureFraming({ ...ws, v: { ...ws.v, site: mixed } }, draft);
    expect(saved.evidence.comparisonNote).toMatch(/Visual comparison only/);
    expect(saved.evidence.readings).toBeUndefined();
    render(<InvestigationShare draft={saved} onClose={vi.fn()} />);
    expect(screen.getByText(/2026-11-11 only/)).toHaveTextContent("13.7%");
    expect(screen.getByText(/Visual comparison only/)).toBeVisible();
  });

  it("copies only explicit inspection settings and keeps notes opt-in", () => {
    const saved = captureFraming(ws, draft);
    const inspection = { mode: "swipe", cut: 0, internal: "omit me" };
    render(<InvestigationShare draft={{ ...saved, notes: "private" }} inspection={inspection} onClose={vi.fn()} />);
    const link = () => read(screen.getByLabelText("Investigation link").value);
    expect(link().view.inspection).toEqual({ mode: "swipe", cut: 0 });
    expect(link().notes).toBeUndefined();
    fireEvent.click(screen.getByLabelText("Include my inspection"));
    expect(link().view.inspection).toBeUndefined();
    expect(link().view.camera).toEqual(view.camera);
    expect(link().evidence.readings).toContain("53.3%");
  });

  it("validates inspection fields against the image pair and strips arbitrary nested data", () => {
    const point = { latitude: -6.09911, longitude: 105.41577 };
    const pair = { place: "anak", mapView: "2d", from, to, layer: "change" };
    const link = (inspection, fields) => investigationLink({ view: { ...pair, ...fields, inspection } });
    const counted = { mode: "counted", point };
    expect(read(link({ ...counted, point: { ...point, extra: 1 } })).view.inspection).toEqual(counted);
    for (const item of [{ mode: "other" }, { mode: "swipe", cut: -1 }, { mode: "swipe", cut: "50" },
      { mode: "before", point }, { mode: "change", point: { ...point, latitude: 120 } }, { ...counted, framed: true }]) {
      expect(link(item)).toBeNull();
    }
    expect(link(counted, { mapView: "3d" })).toBeNull();
    expect(link(counted, { layer: "hh" })).toBeNull();
    expect(link(counted, { to: from })).toBeNull();
    expect(link({ mode: "swipe" }, { from: undefined })).toBeNull();
    expect(read(link({ mode: "counted", framed: true })).view.inspection.framed).toBe(true);
  });

  it("validates camera dimensions, bounds and angles", () => {
    const camera = [91.2, 20.55, 2300, 344, -32, 0];
    const three = { ...view, camera, mapView: "3d" };
    expect(read(investigationLink({ view: three })).view).toEqual(three);
    expect(validInvestigationView({ ...three, camera: [91, 26, 3000, 0, 91, 0] })).toBe(false);
    expect(validInvestigationView({ ...view, camera })).toBe(false);
    expect(validInvestigationView({ ...view, basemap: "clean" })).toBe(true);
    expect(validInvestigationView({ ...view, basemap: "__proto__" })).toBe(false);
    for (const bad of [[91, 99, 10], [12, 0, Infinity], [0, 2, -2], [1, 3, "10"], [1, 2, 3, 4]]) {
      expect(investigationLink({ view: { ...view, camera: bad } })).toBeNull();
    }
  });

  it("preserves a saved center across pixel rounding when shared again", () => {
    const camera = [91.00001, 25.00003, 10];
    expect(captureFraming(ws, { ...draft, view: { ...view, camera } }).view.camera).toEqual(camera);
  });

  it("can fit the selection instead and reports a changed measurement separately", () => {
    const saved = captureFraming(ws, draft);
    const live = { ...saved, evidence: { ...saved.evidence, display: "-40 percentage points" } };
    render(<InvestigationShare draft={saved} received live={live} onClose={vi.fn()} />);
    const link = () => read(screen.getByLabelText("Investigation link").value);
    expect(link().view.camera).toEqual(view.camera);
    expect(screen.getByText(/Live data differs/).closest('[role="status"]')).toHaveTextContent("-40 percentage points");
    fireEvent.change(screen.getByLabelText("Map framing"), { target: { value: "area" } });
    expect(link().view.camera).toBeUndefined();
    expect(link().evidence.display).toBe("-39.6 percentage points");
  });

  it("coalesces a short series of zooms and keeps the prior selection", () => {
    let state = { entries: [], cursor: -1 };
    for (const scale of [null, 7, 8, 9]) {
      const item = { ...view, camera: scale ? [91, 25, scale] : undefined };
      state = recordMap(state, { view: item, hash: JSON.stringify(item) }, false, 100 * scale);
    }
    expect(state.entries.map((item) => item.view.camera)).toEqual([undefined, [91, 25, 9]]);
  });
});

it("presents ordered slides with saved notes, keyboard navigation and a return to findings", () => {
  const show = vi.fn();
  const switchMode = vi.fn();
  const items = ["First", "Second"].map((title, id) => ({ title, id, view, notes: "My observation", evidence: { source: "NASA" } }));
  function Demo() {
    const [presentation, setPresentation] = useState({ title: "Sample", items, index: 0 });
    return <StoryPresentation ws={{ active: true, draft: { view }, tour: {}, refs: { sidebarRef: {} }, act: { showSavedFinding: show, switchMode }, notebook: { presentation, setPresentation } }} />;
  }
  render(<Demo />);
  expect(show).toHaveBeenCalledWith(items[0]);
  expect(screen.getByText("My observation")).toBeVisible();
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(show).toHaveBeenLastCalledWith(items[1]);
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(show).toHaveBeenLastCalledWith(items[0]);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(switchMode).toHaveBeenCalledWith("mine");
  expect(screen.queryByRole("region", { name: "Story presentation" })).not.toBeInTheDocument();
});
