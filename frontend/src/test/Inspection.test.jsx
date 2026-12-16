import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "./render.jsx";
import ImageReview from "../components/land/ImageReview.jsx";
import { changeMap } from "../services/landchange.js";

// Web Mercator alignment and the actual image overlays are covered by the
// grid and browser tests. These checks exercise the same controlled state a
// share link supplies, including the first render before the grid arrives.
let container;
const map = { getContainer: () => container };
vi.mock("react-leaflet", () => ({
  useMap: () => map,
  Pane: ({ children }) => children,
  ImageOverlay: ({ className }) => <span className={className} />,
  CircleMarker: ({ className }) => <span className={className} />,
  Rectangle: ({ className }) => <span className={className} />,
}));
const passes = [
  { date: "2026-07-14", quality: "provisional", image_url: "before.png", hh_url: "a", mode: "A" },
  { date: "2026-11-11", quality: "validated", image_url: "after.png", hh_url: "b", mode: "A" },
];
const bbox = [10, 15, 11, 16];
const study = {
  product: "GCOV", bbox, scenes: passes, story_metric: "water_pct",
  observations: passes.map(({ date }, i) => ({ observed_on: date, metric: "water_pct", value: 10 + i })),
};
const maps = {
  inspect: async () => ({
    ...changeMap([100, 100], [200, 100], 2, 1, { inspect: true, removeShift: false, radius: 0 }),
    url: "mask.png",
  }),
};
const button = (name) => screen.getByRole("button", { name });

function Harness({ initial, gallery }) {
  const [inspection, setInspection] = useState(initial);
  const ws = {
    sel: { inspection, setInspection, siteBefore: passes[0].date, siteLayer: "water" },
    map: { sceneOverlay: {} }, images: { siteLayers: true }, ui: { overlayOpacity: 0.8 },
    v: gallery ? { landSite: { passes, bbox } } : { site: study, shownDate: passes[1].date },
    land: {
      layer: "change", changing: true, compared: { from: passes[0].date, to: passes[1].date },
      maps, change: { result: { url: "change.png" } }, removeShift: false,
    },
  };
  return <ImageReview ws={ws}>{() => null}</ImageReview>;
}

describe("Inspection controls", () => {
  beforeEach(() => {
    container = document.createElement("div");
    container.className = "map-frame";
    document.body.append(container);
  });
  afterEach(() => container.remove());

  it("focuses the divider on keyboard activation, labels each date and restores focus on Escape", async () => {
    render(<Harness />);
    fireEvent.click(button("Swipe"), { detail: 0 });
    const divider = screen.getByRole("slider", { name: "Swipe divider" });
    await waitFor(() => expect(divider).toHaveFocus());
    expect(screen.getByText("2026-07-14 · provisional")).toBeVisible();
    expect(screen.getByText("2026-11-11 · validated")).toBeVisible();
    fireEvent.change(divider, { target: { value: "38" } });
    expect(divider).toHaveAttribute("aria-valuetext", "38% 2026-07-14, 62% 2026-11-11");
    fireEvent.keyDown(divider, { key: "Escape" });
    expect(button("Swipe")).toHaveFocus();
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("opens a shared divider without taking focus, even at the endpoint", () => {
    render(<Harness initial={{ mode: "swipe", cut: 0 }} />);
    const divider = screen.getByRole("slider");
    expect(divider).toHaveValue("0");
    expect(divider).not.toHaveFocus();
  });

  it("restores a shared mask and point, keeping the point on the continuous view", async () => {
    const { container } = render(<Harness gallery initial={{ mode: "counted", point: { latitude: 15.5, longitude: 10.25 } }} />);
    expect(await screen.findByText("Counted · brighter")).toBeVisible();
    expect(container.querySelector(".ir-mask")).toBeInTheDocument();
    expect(container.querySelector(".ir-point")).toBeInTheDocument();
    expect(screen.getByText(/Smoothed change/)).toHaveTextContent("+13.78 dB");
    expect(screen.getByText(/HH grid at point/)).toHaveTextContent("-16.22 dB → -2.44 dB");
    fireEvent.click(button("Show full layer"));
    expect(button("Show counted pixels")).toBeVisible();
    expect(container.querySelector(".ir-mask")).toBeNull();
    expect(container.querySelector(".ir-point")).toBeInTheDocument();
  });
});
