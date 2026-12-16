import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "./render.jsx";
import { investigationLink, readInvestigation, validInvestigationView } from "../workspace/investigation.js";
import { useWorkspace } from "../workspace/useWorkspace.js";
import { recordMap } from "../workspace/state/useInvestigationHistory.js";
import InvestigationTools from "../workspace/components/InvestigationTools.jsx";
import { TOUR_STORAGE_KEY } from "../services/tour.js";
import { searchGranules } from "../services/api.js";

vi.mock("../services/api.js", async (original) => {
  const site = {
    id: 3, slug: "delta", name: "Delta", product: "GCOV", bbox: [1, 1, 2, 2],
    observations: [{ metric: "hh_db" }], scenes: ["2026-01-01", "2026-01-13"].map((date) => ({ date, image_url: "/" + date })),
  };
  return {
    ...(await original()),
    fetchSites: async () => [site], fetchSite: async () => site,
    fetchProducts: async () => [], fetchChangeTypes: async () => [],
    fetchStories: async () => ({ stories: [] }),
    fetchLandChange: async () => ({ sites: [{ ...site, slug: "island", passes: site.scenes.map((s) => ({ ...s, hh_url: s.image_url })) }] }),
    fetchCoverage: async () => ({}), searchGranules: vi.fn(async ({ product }) => ({ product, granules: [], hits: 0 })),
  };
});

const bbox = [10.1123456789, 20, 11, 21.987654321];
const line = [[-155.3, 19.4], [-155.27, 19.42], [-155.21, 19.38]];
const catalog = { product: "GOFF", start: "2026-01-01", end: "2026-03-30", mode: "mosaic", layer: "color" };
const shared = (view, options) => investigationLink({
  view: { mode: "investigate", ...view }, evidence: { source: "Example archive", granule: "G1" }, notes: "Visible only on request Δ",
}, { origin: "", ...options });

function Harness() {
  const ws = useWorkspace(true);
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  return <>
    <output data-testid="url">{search + hash}</output>
    <output data-testid="view">{JSON.stringify(ws.mapState)}</output>
    <button type="button" onClick={() => ws.act.selectArea(bbox)}>Draw box</button>
    <button type="button" onClick={() => ws.act.selectLine(line)}>Draw profile</button>
    <button type="button" onClick={() => navigate(-1)}>Back</button>
    <button type="button" onClick={() => ws.ui.setOverlayOpacity(0.3)}>Dim</button>
    <InvestigationTools ws={ws} />
  </>;
}
const open = (entry) => render(<MemoryRouter initialEntries={[entry]}><Harness /></MemoryRouter>);
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const current = () => JSON.parse(screen.getByTestId("view").textContent);
const url = () => screen.getByTestId("url").textContent;

beforeEach(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  window.localStorage.setItem(TOUR_STORAGE_KEY, "done");
  window.sessionStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("investigation links", () => {
  it("coalesces repeated slider positions, keeps other settings distinct and bounds the stack", () => {
    let state = { entries: [], cursor: -1 };
    const push = (view, time) => {
      state = recordMap(state, { view, hash: JSON.stringify(view) }, false, time);
    };
    const view = { place: "island", mode: "investigate", to: "2026-01-01" };
    push(view, 0);
    push({ ...view, mode: "stories" }, 20);
    push({ ...view, to: "2026-01-13" }, 100);
    push({ ...view, to: "2026-01-25" }, 200);
    push({ ...view, to: "2026-01-25", opacity: 0.2 }, 300);
    expect(state.entries.map((e) => e.view.to)).toEqual(["2026-01-01", "2026-01-25", "2026-01-25"]);
    for (let i = 0; i < 45; i++) push({ place: "place-" + i }, 400 + i);
    expect(state.entries.length).toBe(30);
    expect(state.entries[0].view.place).toBe("place-15");
    expect(state.cursor).toBe(29);
  });

  it("keeps notes out unless opted in and rejects invalid inputs", () => {
    const decode = (link) => readInvestigation(new URL(link, "https://app.test").hash).snapshot;
    expect(decode(shared({ bbox }))).not.toHaveProperty("notes");
    expect(decode(shared({ line }, { includeNotes: true }))).toMatchObject({ view: { line }, notes: "Visible only on request Δ" });
    for (const invalid of [
      { bbox: [2, 1, 1, 2] }, { bbox: [0, 0, 1, 91] }, { bbox, line }, { line: [[1, 2], [5, 6]] },
      { line: [[1, 2], [1, 2]] }, { bbox, opacity: Infinity }, { place: "../" }, { place: "island", layer: "oops" },
      { site: "delta", date: "2026-02-30" }, { bbox, catalog: { ...catalog, product: "invalid" } },
    ]) {
      expect(validInvestigationView(invalid)).toBe(false);
      expect(shared(invalid)).toBeNull();
    }
    expect(readInvestigation("#map=1." + "x".repeat(25000))).toEqual({ invalid: true });
    // Historical notebooks retain the user's geometry even for lines
    // outside the current processing limit. Links still enforce that limit.
    const backup = { allowOutOfRangeLine: true };
    expect(validInvestigationView({ line: [[1, 2], [5, 6]] }, backup)).toBe(true);
    expect(validInvestigationView({ line: [[1, 2], [5, 90]] }, backup)).toBe(false);
  });

  it("shows shared evidence, preserves a catalog box on reload and removes notes on edit", async () => {
    const link = shared({ bbox, catalog, opacity: 0.45 }, { includeNotes: true });
    const first = open(link);
    await waitFor(() => expect(current()).toMatchObject({ bbox, catalog, opacity: 0.45 }));
    expect(searchGranules).toHaveBeenCalledWith(expect.objectContaining({ bbox, product: "GOFF", end: catalog.end }), expect.any(AbortSignal));
    expect(url()).toContain("#investigation=");
    click(/Shared investigation/);
    expect(screen.getByText("Visible only on request Δ")).toBeVisible();
    expect(screen.getByText(/Example archive/)).not.toBeVisible();
    fireEvent.click(screen.getByText("Map settings, sources and capture time"));
    expect(screen.getByText(/Example archive/)).toBeVisible();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    click("Close");
    click("Dim");
    await waitFor(() => expect(url()).toContain("#map="));
    const changed = "/workspace" + url();
    expect(readInvestigation(new URL(changed, "https://test").hash).snapshot).not.toHaveProperty("notes");
    first.unmount();
    open(changed);
    await waitFor(() => expect(current()).toMatchObject({ bbox, catalog, opacity: 0.3 }));
  });

  it.each([
    { site: "delta", from: "2026-01-13", to: "2026-01-01", layer: "hh" },
    { place: "island", from: "2026-01-01", to: "2026-01-13", layer: "change", removeShift: false },
    { line, motion: "los", from: "2026-01-01", to: "2026-01-13" },
  ])("reopens dates and settings for %j", async (view) => {
    open(shared(view));
    await waitFor(() => expect(current()).toMatchObject(view));
    expect(url()).toContain("#investigation=");
  });

  it("shares a live drawing through the toolbar without persisting its notes", async () => {
    open("/workspace?mode=investigate");
    click("Draw profile");
    await waitFor(() => expect(url()).toContain("#map="));
    click("Share investigation");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Sensitive note" } });
    const link = screen.getByLabelText("Investigation link").value;
    expect(readInvestigation(new URL(link).hash).snapshot).toMatchObject({ view: { line }, notes: "Sensitive note" });
    fireEvent.click(screen.getByRole("checkbox"));
    expect(readInvestigation(new URL(screen.getByLabelText("Investigation link").value).hash).snapshot).not.toHaveProperty("notes");
    expect(url()).not.toContain("investigation=");
  });

  it("revisits drawings with Back, Undo, Redo, and the menu, then drops the old redo branch", async () => {
    open("/workspace?mode=investigate");
    click("Draw box");
    await waitFor(() => expect(url()).toContain("#map="));
    click("Draw profile");
    await waitFor(() => expect(current()).toMatchObject({ line }));
    click("Undo map change");
    await waitFor(() => expect(current()).toMatchObject({ bbox }));
    click("Redo map change");
    await waitFor(() => expect(current()).toMatchObject({ line }));
    click("Back");
    await waitFor(() => expect(current()).toMatchObject({ bbox }));
    click("Map history");
    click(/A line you drew/);
    await waitFor(() => expect(current()).toMatchObject({ line }));
    click("Undo map change");
    await waitFor(() => expect(current()).toMatchObject({ bbox }));
    click("Dim");
    await waitFor(() => expect(screen.getByRole("button", { name: "Redo map change" })).toBeDisabled());
  });

  it("refuses a corrupt fragment before starting a catalog search", async () => {
    open("/workspace?mode=investigate#investigation=1.corrupt");
    expect(await screen.findByRole("alert")).toHaveTextContent("incomplete or invalid");
    expect(searchGranules).not.toHaveBeenCalled();
  });
});
