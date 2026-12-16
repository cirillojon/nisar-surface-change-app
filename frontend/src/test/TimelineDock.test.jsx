import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "./render.jsx";
import TimelineDock from "../workspace/components/TimelineDock.jsx";

const site = {
  id: 1, product: "GCOV", story_metric: "water_pct",
  footprint: { status: "ok", pct_of_box: 83.1, passes: 12 },
  scenes: ["2026-07-14", "2026-10-18", "2026-10-30", "2026-11-11"].map((date, i) => ({
    date, image_url: "/" + date, mode: i === 2 ? "4005_DHDH" : "2005_QPDH",
    quality: i < 2 ? "provisional" : "validated",
  })),
};
site.observations = site.scenes.map(({ date }, i) => ({
  observed_on: date, metric: "water_pct", value: [53.3, 17.2, 19, 13.7][i],
}));
const storyPair = { from: site.scenes[0].date, to: site.scenes[3].date };
const props = {
  site, sceneIndex: 3, storyPair, suggestedBefore: storyPair.from, land: {}, siteLegend: { text: "Water key" },
  siteLayer: "water", opacity: 0.85, onOpacityChange: () => {}, onSceneIndexChange: () => {},
};
const summary = () => screen.getByRole("group", { name: "Map comparison" });
afterEach(() => vi.unstubAllGlobals());

describe("study timeline", () => {
  it("keeps the story result visible on a phone and names both statuses when the picker opens", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<TimelineDock {...props} beforeIndex={0} comparison={{ ...storyPair, before: 0 }} />);
    expect(summary()).toHaveTextContent("Open water · −39.6 percentage points");
    expect(summary()).toHaveTextContent("Jul 14 53.3% provisional → Nov 11 13.7% validated");
    expect(summary()).toHaveTextContent("83.1% of the box imaged on all 12 passes");
    expect(screen.queryByLabelText("Before date")).toBeNull();
    expect(screen.queryByLabelText("Jump to pass")).toBeNull();
    expect(screen.queryByLabelText("Scene date")).toBeNull();
    fireEvent.click(screen.getByText("Edit dates"));
    const picker = (await screen.findByLabelText("Before date")).closest("details");
    const jump = screen.getByLabelText("Jump to pass");
    expect(jump.options[2].text).toContain("2026-10-30 · different radar mode · images only");
    expect(jump.options[1].text).not.toContain("images only");
    expect(within(picker).getByText("From · provisional")).toBeVisible();
    expect(within(picker).getByText("To · validated")).toBeVisible();
    fireEvent.click(screen.getByText("Done"));
    expect(await screen.findByText("Edit dates")).toBeVisible();
    expect(summary()).toHaveTextContent("−39.6");
  });

  it("tracks the active reference, reports incompatible dates and clears the story result off its end date", async () => {
    const { rerender } = render(<TimelineDock {...props} />);
    expect(summary()).toHaveTextContent("−39.6");
    rerender(<TimelineDock {...props} beforeIndex={1} />);
    expect(summary()).toHaveTextContent("−3.5");
    rerender(<TimelineDock {...props} beforeIndex={2} />);
    expect(summary()).toHaveTextContent("Visual comparison only · different radar mode");
    expect(summary()).not.toHaveTextContent("percentage points");
    fireEvent.click(screen.getByText("Edit dates"));
    const jump = await screen.findByLabelText("Jump to pass");
    expect(jump.options[3].text).toContain("different radar mode");
    expect(jump.options[2].text).not.toContain("different radar mode");
    rerender(<TimelineDock {...props} sceneIndex={1} />);
    expect(screen.queryByRole("group", { name: "Map comparison" })).toBeNull();
  });

  it("keeps the picker closed when restoring a swipe comparison on a wide screen", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    render(<TimelineDock {...props} beforeIndex={0} comparison={{ ...storyPair, before: 0 }} inspection={{ mode: "swipe" }} />);
    expect(screen.getByText("Edit dates")).toBeVisible();
    expect(screen.queryByLabelText("Before date")).toBeNull();
    expect(summary()).toHaveTextContent("−39.6");
  });

  it("keeps the applied pair when previewing the earlier image and opening the date editor", async () => {
    const onComparisonToggle = vi.fn();
    const onSceneIndexChange = vi.fn();
    render(<TimelineDock {...props} displayDate={storyPair.from} beforeIndex={0} onComparisonToggle={onComparisonToggle}
      onSceneIndexChange={onSceneIndexChange} />);
    expect(summary()).toHaveTextContent("Viewing Jul 14");
    expect(summary()).toHaveTextContent("−39.6");
    fireEvent.click(screen.getByText("Edit dates"));
    const picker = await screen.findByLabelText("Jump to pass");
    expect(picker).toHaveValue("3");
    expect(onComparisonToggle).not.toHaveBeenCalled();
    expect(onSceneIndexChange).not.toHaveBeenCalled();
    fireEvent.keyDown(picker, { key: "Escape" });
    expect(await screen.findByText("Edit dates")).toHaveFocus();
    expect(summary()).toHaveTextContent("Viewing Jul 14");
  });

  it("shows the preview reading and quality while editing only the chosen endpoint", async () => {
    const start = vi.fn();
    const end = vi.fn();
    const preview = vi.fn();
    render(<TimelineDock {...props} displayDate="2026-10-18" beforeIndex={0} onBeforeChange={start}
      onPreviewDate={preview} onSceneIndexChange={end} />);
    expect(summary()).toHaveTextContent("Viewing Oct 18 · 17.2% · provisional");
    expect(summary()).toHaveTextContent("−39.6");
    fireEvent.click(screen.getByText("Edit dates"));
    const slider = await screen.findByLabelText("Scene date");
    expect(slider).toHaveAttribute("aria-valuetext", "2026-10-18");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(preview).toHaveBeenCalledWith("2026-10-30");
    expect(start).not.toHaveBeenCalled();
    expect(end).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Jump to pass").options[0]).toBeDisabled();
    expect(screen.getByLabelText("Before date").options[3]).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Use as start" }));
    expect(start).toHaveBeenCalledWith(1);
    expect(end).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Use as end" }));
    expect(end).toHaveBeenCalledWith(1);
  });

  it("keeps the reference fixed when editing the end from the date picker or scrubber", async () => {
    const onComparisonToggle = vi.fn();
    const onSceneIndexChange = vi.fn();
    render(<TimelineDock {...props} onComparisonToggle={onComparisonToggle} onSceneIndexChange={onSceneIndexChange} />);
    fireEvent.click(screen.getByText("Edit dates"));
    fireEvent.change(await screen.findByLabelText("Jump to pass"), { target: { value: "1" } });
    expect(onComparisonToggle).toHaveBeenCalledWith(true, 0);
    expect(onSceneIndexChange).toHaveBeenCalledWith(1);
    fireEvent.keyDown(screen.getByLabelText("Scene date"), { key: "ArrowLeft" });
    expect(onComparisonToggle).toHaveBeenCalledTimes(2);
    expect(onSceneIndexChange).toHaveBeenLastCalledWith(2);
  });

  it("keeps the playback and layer controls directly accessible in guided views", () => {
    const siteLayers = [{ id: "water", label: "Water" }, { id: "hh", label: "HH" }];
    render(<TimelineDock {...props} guided siteLayers={siteLayers} />);
    expect(screen.getByLabelText("Image layer")).toHaveValue("water");
    expect(screen.getByLabelText("Map overlay opacity")).toBeVisible();
    expect(screen.getByLabelText("Scene date")).toHaveAttribute("aria-valuetext", storyPair.to);
    expect(screen.getByLabelText("Jump to pass")).toHaveValue("3");
    expect(screen.getByRole("button", { name: /Play/ })).toBeVisible();
    expect(screen.queryByText("Edit dates")).toBeNull();
  });

  it("moves layer and opacity controls into their own panel even while editing dates", async () => {
    const layersHost = document.createElement("div");
    const onOpacityChange = vi.fn();
    const onSiteLayerChange = vi.fn();
    const siteLayers = [{ id: "water", label: "Water" }, { id: "hh", label: "HH" }];
    render(<TimelineDock {...props} siteLayers={siteLayers} mapSiteUrl={(s) => s} layersHost={layersHost}
      onSiteLayerChange={onSiteLayerChange} onOpacityChange={onOpacityChange} />);
    fireEvent.click(screen.getByText("Edit dates"));
    await screen.findByLabelText("Before date");
    expect(screen.queryByLabelText("Map overlay opacity")).toBeNull();
    expect(screen.queryByLabelText("Image layer")).toBeNull();
    fireEvent.change(within(layersHost).getByLabelText("Image layer"), { target: { value: "hh" } });
    fireEvent.change(within(layersHost).getByLabelText("Map overlay opacity"), { target: { value: "0.5" } });
    expect(onSiteLayerChange).toHaveBeenCalledWith("hh");
    expect(onOpacityChange).toHaveBeenCalledWith(0.5);
  });
});
