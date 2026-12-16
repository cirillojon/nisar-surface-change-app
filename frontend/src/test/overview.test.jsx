import { Suspense } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import GlobeMap from "../components/GlobeMap.jsx";
import { unitPoint, coordinates, createOverview } from "../components/globe/overviewScene.js";

vi.mock("../components/globe/overviewScene.js", async (load) => ({
  ...await load(), createOverview: vi.fn(),
}));
vi.mock("../components/DetailedGlobe.jsx", () => ({
  default: ({ drawing, orbit, focusBbox }) => <div data-testid="detail">{drawing ?? orbit?.mode ?? focusBbox?.join(",")}</div>,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("uses the surface texture's longitude convention for both marker projection and picking", () => {
  expect(unitPoint(0, 0).x).toBeCloseTo(1);
  expect(unitPoint(90, 0).z).toBeCloseTo(-1);
  for (const [lon, lat] of [[-155.3, 19.4], [179.9, -70.5], [0, 85], [10, 20]]) {
    const point = unitPoint(lon, lat);
    expect(point.length()).toBeCloseTo(1);
    const result = coordinates(point.multiplyScalar(3));
    expect(result.lon).toBeCloseTo(lon);
    expect(result.lat).toBeCloseTo(lat);
  }
});

function view(props) {
  return <Suspense fallback="Loading"><GlobeMap {...props} /></Suspense>;
}

it("forwards marker selections and map clicks and disposes the overview when upgrading", async () => {
  const engine = { markers: vi.fn(), zoom: vi.fn(), home: vi.fn(), destroy: vi.fn() };
  createOverview.mockReturnValue(engine);
  const onSelectSite = vi.fn();
  const onMapClick = vi.fn();
  render(view({ sites: [{ id: 17, latitude: 1, longitude: 2, name: "Delta" }], onSelectSite, onMapClick }));
  const advanced = await screen.findByRole("button", { name: "Detailed globe" });
  await waitFor(() => expect(engine.markers).toHaveBeenCalled());
  const [[element]] = engine.markers.mock.calls[0];
  fireEvent.click(element.el);
  expect(onSelectSite).toHaveBeenCalledWith(17);
  act(() => createOverview.mock.calls[0][1].onPick({ lat: 33, lon: 10 }));
  expect(onMapClick).toHaveBeenCalledWith({ latitude: 33, longitude: 10 });
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(engine.zoom).toHaveBeenCalledWith(0.75);
  fireEvent.click(advanced);
  expect(await screen.findByTestId("detail")).toBeInTheDocument();
  expect(engine.destroy).toHaveBeenCalledOnce();
});

it.each([
  { drawing: "line" }, { drawing: "area" }, { orbit: { mode: "live" } },
  { focusBbox: [1, 2, 3, 4] }, { heatmap: { url: "/tile.png" } }, { regionLayers: { tiles: [] } },
])("starts detailed views directly and keeps the engine when controls close: %o", async (props) => {
  const { rerender } = render(view(props));
  expect(await screen.findByTestId("detail")).toBeInTheDocument();
  rerender(view({}));
  expect(screen.getByTestId("detail")).toBeInTheDocument();
  expect(createOverview).not.toHaveBeenCalled();
});
