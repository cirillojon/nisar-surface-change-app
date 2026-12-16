import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { searchGranules } from "../services/api.js";
import WatchList from "../workspace/research/WatchList.jsx";
import ResearchBar from "../workspace/research/ResearchBar.jsx";
import { useWatches, watchCandidate } from "../workspace/research/watches.js";

vi.mock("../services/api.js", () => ({ API_BASE: "", searchGranules: vi.fn() }));

const KEY = "nisar.watches.v1";
const store = window.localStorage;
const mockStorage = (key) => vi.spyOn(Object.hasOwn(store, key) ? store : Object.getPrototypeOf(store), key);
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const site = { site: "delta", product: "GCOV", name: "Delta", date: "2026-02-01" };
const gallery = { place: "lava", product: "GCOV", name: "Volcano", from: "2026-02-01", to: "2026-03-01", layer: "hh" };
const area = { bbox: [1, 2, 3, 4], name: "Box", catalog: {
  product: "SME2", mode: "time", layer: "soil_moisture", start: "2026-01-01", end: "2026-05-31", date: "2026-05-21",
} };
const open = vi.fn();
const invalidateQueries = vi.fn();
const workspace = (view, data) => ({
  draft: { title: "Watch", view }, active: true,
  data: { sites: [], landChange: { sites: [] }, queryClient: { invalidateQueries }, ...data },
});
const watch = (view) => watchCandidate(workspace(view));
const saved = () => JSON.parse(store.getItem(KEY));
const seed = (...views) => store.setItem(KEY, JSON.stringify(views.map(watch)));

function Watches({ view, data, online = true }) {
  const watches = useWatches(workspace(view, data), online);
  return <WatchList watches={watches} open={open} online={online} />;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  store.clear();
});

it("keeps research tools available without a selection and restores focus on Escape", () => {
  const { rerender } = render(<ResearchBar ws={{ ...workspace(site), draft: null }} />);
  const toggle = screen.getByRole("button", { name: "Research tools" });
  expect(screen.queryByRole("button", { name: "What changed?" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Offline" })).toBeNull();
  fireEvent.click(toggle);
  for (const name of ["Compare places", "Watching", "Offline"]) {
    expect(screen.getByRole("button", { name })).toBeVisible();
  }
  fireEvent.keyDown(screen.getByRole("button", { name: "Watching" }), { key: "Escape" });
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  rerender(<ResearchBar ws={workspace(site)} />);
  expect(screen.getByRole("button", { name: "What changed?" })).toBeVisible();
  fireEvent.click(toggle);
  expect(screen.getByRole("button", { name: "Watch this area" })).toBeVisible();
});

it("watches only supported selections and distinguishes products over one area", () => {
  expect(watch({ line: [[1, 2], [1.1, 2.1]] })).toBeNull();
  expect(watch({ ...site, catalog: area.catalog })).toBeNull();
  expect(watch({ ...area, bbox: [1, 2, 1, 2] })).toBeNull();
  expect(watch(area).since).toBe("2026-05-21");
  expect(watch(area).id).not.toBe(watch({ ...area, catalog: { ...area.catalog, product: "GCOV", layer: "hh" } }).id);
});

it("keeps a site watch while loading and reopens, marks reviewed and removes it", () => {
  const { rerender } = render(<Watches view={site} data={{ loading: true }} />);
  click("Watch this area");
  expect(screen.getByRole("status")).toHaveTextContent("Checking");
  expect(screen.getByRole("button", { name: "Checking…" })).toBeDisabled();
  expect(saved()[0].since).toBe(site.date);
  rerender(<Watches view={site} data={{ sites: [{ slug: site.site, last_date: "2026-02-15" }] }} />);
  expect(screen.getByRole("status")).toHaveTextContent("New pass · 2026-02-15");
  click("Open new pass");
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-02-15", from: site.date, to: "2026-02-15" }));
  click("Mark reviewed");
  expect(saved()[0].since).toBe("2026-02-15");
  expect(screen.getByRole("status")).toHaveTextContent("No later dates");
  click("Stop watching");
  expect(saved()).toEqual([]);
  expect(searchGranules).not.toHaveBeenCalled();
});

it("distinguishes loading, missing and unsorted gallery passes", () => {
  seed(gallery);
  const { rerender } = render(<Watches data={{ landChange: null }} />);
  expect(screen.getByRole("status")).toHaveTextContent("Checking");
  rerender(<Watches data={{ landChange: { sites: [{ slug: "lava" }] } }} />);
  expect(screen.getByRole("status")).toHaveTextContent("No current record");
  const passes = [{ date: "2026-04-28" }, { date: "2026-03-15" }];
  rerender(<Watches data={{ landChange: { sites: [{ slug: "lava", passes }] } }} />);
  click("Open new pass");
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ place: "lava", from: gallery.to, to: "2026-04-28", layer: "hh" }));
});

it("rechecks watched published records when the browser reconnects", async () => {
  seed(site);
  const { rerender } = render(<Watches online={false} />);
  expect(invalidateQueries).not.toHaveBeenCalled();
  invalidateQueries.mockResolvedValue(undefined);
  await act(async () => rerender(<Watches />));
  expect(invalidateQueries).toHaveBeenCalledOnce();
  const [{ predicate }] = invalidateQueries.mock.calls[0];
  expect(predicate({ queryKey: ["sites"] })).toBe(true);
  expect(predicate({ queryKey: ["profile-job", "unrelated"] })).toBe(false);
});

it("keeps partial results explicit and opens the newest pass using the watched product", async () => {
  searchGranules.mockResolvedValue({ hits: 84, granules: [
    { start: "2026-06-12T12:00:00Z" }, { start: "2026-06-01T12:00:00Z" },
  ] });
  render(<Watches view={area} />);
  click("Watch this area");
  expect(await screen.findByText(/Additional dates may exist/)).toBeVisible();
  expect(searchGranules).toHaveBeenCalledWith(expect.objectContaining({
    bbox: area.bbox, product: "SME2", start: "2026-05-21", limit: 50,
  }), expect.any(AbortSignal));
  click("Open new pass");
  expect(open.mock.calls[0][0].catalog).toMatchObject({
    product: "SME2", layer: "soil_moisture", date: "2026-06-12", start: "2026-06-12", end: "2026-06-12",
  });
});

it("aborts a sequential batch offline and ignores late results on reconnect", async () => {
  seed(area, { ...area, bbox: [2, 3, 4, 5], name: "Second" });
  let finish;
  searchGranules.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValue({ hits: 0, granules: [] });
  const { rerender } = render(<Watches />);
  expect(searchGranules).toHaveBeenCalledTimes(1);
  const signal = searchGranules.mock.calls[0][1];
  rerender(<Watches online={false} />);
  expect(signal.aborted).toBe(true);
  expect(screen.getAllByText(/Reconnect/)).toHaveLength(2);
  rerender(<Watches />);
  await waitFor(() => expect(screen.getAllByText(/No later dates/)).toHaveLength(2));
  await act(async () => finish({ hits: 1, granules: [{ start: "2026-06-15" }] }));
  expect(screen.queryByText(/New pass/)).toBeNull();
  expect(searchGranules).toHaveBeenCalledTimes(3);
});

it("shows refresh and malformed catalog failures instead of claiming no new dates", async () => {
  seed(area);
  searchGranules.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValueOnce({ hits: 1, granules: [{}] });
  invalidateQueries.mockRejectedValueOnce(new Error("offline"));
  render(<Watches />);
  expect(await screen.findByText(/Catalog unavailable/)).toBeVisible();
  click("Refresh watches");
  expect(await screen.findByRole("alert")).toHaveTextContent("Refresh failed");
  expect(await screen.findByText(/incomplete dates/)).toBeVisible();
  expect(screen.queryByText(/No later dates/)).toBeNull();
});

it("never overwrites unreadable watch data and can retry a blocked read", () => {
  seed(site);
  const read = mockStorage("getItem").mockImplementation(() => { throw new Error("blocked"); });
  render(<Watches view={gallery} />);
  expect(screen.getByRole("alert")).toHaveTextContent("could not be read");
  read.mockRestore();
  click("Retry watch storage");
  expect(screen.getByText("Delta")).toBeVisible();
  store.setItem(KEY, "invalid");
  click("Stop watching");
  expect(store.getItem(KEY)).toBe("invalid");
  expect(screen.getByText("Delta")).toBeVisible();
  expect(screen.getByRole("button", { name: "Stop watching" })).toBeDisabled();
});

it("reports a full browser and an ignored write without displaying a phantom watch", () => {
  const write = mockStorage("setItem").mockImplementationOnce(() => { throw new DOMException("full", "QuotaExceededError"); })
    .mockImplementationOnce(() => {});
  render(<Watches view={gallery} />);
  for (let i = 0; i < 2; i++) {
    click("Watch this area");
    expect(screen.getByRole("alert")).toHaveTextContent("could not be saved");
    expect(screen.queryByRole("button", { name: "Stop watching" })).toBeNull();
  }
  write.mockRestore();
  click("Watch this area");
  expect(saved()[0].since).toBe(gallery.to);
});

it("does not erase another tab's review when a stale control is clicked", () => {
  seed(site);
  render(<Watches />);
  const latest = [{ ...saved()[0], since: "2026-03-04" }];
  store.setItem(KEY, JSON.stringify(latest));
  click("Stop watching");
  expect(screen.getByRole("alert")).toHaveTextContent("another tab");
  expect(saved()).toEqual(latest);
});
