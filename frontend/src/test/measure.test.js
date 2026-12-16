import { createElement } from "react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "./render.jsx";
import { Analysis } from "../workspace/research/Analysis.jsx";
import ResearchBar from "../workspace/research/ResearchBar.jsx";
import { defaultPair, measure, profileChange, referenceNotes, storyPair, windowPair } from "../workspace/research/measure.js";

const dates = Array.from({ length: 11 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + 12 * i)).toISOString().slice(0, 10));
const scenes = dates.map((date, i) => ({ date, mode: i % 2 ? "4005_DHDH" : "2005_QPDH", quality: "provisional", valid_pct: 96 }));
const observations = dates.map((observed_on, i) => ({
  metric: "water_pct", observed_on, value: i === 10 ? 40 : i + 2, unit: "%", source: "nisar",
}));
const site = {
  name: "Floodplain", product: "GCOV", story_metric: "water_pct", scenes, observations,
  footprint: { status: "ok", pct_of_box: 92, uncertainty_pp: 0.6, estimated: [dates[8], dates[10]] },
};

it("uses the closest compatible observation and same-mode baseline through interleaved radar modes", () => {
  const result = measure(site);
  expect(result.a.date).toBe(dates[8]);
  expect(result).toMatchObject({ before: 10, after: 40, delta: 30, days: 24, n: 4, median: 2, notable: true, uncertainty: 1.2 });
  expect(measure(site, dates[10], dates[8])).toMatchObject({ delta: -30, n: 4, days: 24 });
  expect(windowPair(site, dates[1], dates[8])).toEqual([dates[1], dates[8]]);
  expect(windowPair(site, dates[10], dates[10])).toBeNull();
});

it("rejects unavailable measurements, different modes, and insufficient shared water coverage", () => {
  expect(measure(site, dates[9], dates[10]).error).toMatch(/modes/);
  expect(measure(site, dates[8], "2025-01-01").error).toMatch(/coverage/);
  expect(measure({ ...site, footprint: { status: "insufficient" } }).error).toMatch(/footprint/);
  expect(measure({ ...site, observations: observations.slice(0, -1) }).error).toBeTruthy();
  expect(measure({ ...site, scenes: scenes.map((s) => ({ ...s, valid_pct: 0 })) }).error).toMatch(/coverage/);
  expect(measure({ ...site, footprint: { ...site.footprint, uncertainty_pp: 20 } }).notable).toBe(false);
  expect(measure({ ...site, footprint: { ...site.footprint, uncertainty_pp: null } }).notable).toBe(false);
});

it("keeps non-NISAR observations and values in a different unit out of a difference", () => {
  const other = { ...observations.at(-1), value: 99 };
  const mixed = [...observations, { ...other, source: "field" }, { ...other, unit: "m" }];
  expect(measure({ ...site, observations: mixed }).delta).toBe(30);
  expect(measure({ ...site, observations: [...observations, other] }).error).toMatch(/missing/);
});

it("uses signed cumulative GUNW displacement with no GCOV mode or footprint", () => {
  const radar = {
    product: "GUNW", scenes: dates.slice(0, 2).map((date) => ({ date, mode: null })),
    observations: [0, -3].map((value, i) => ({ value, metric: "los_mm", observed_on: dates[i], unit: "mm" })),
  };
  expect(measure(radar)).toMatchObject({ delta: -3, metric: "los_mm", notable: false, median: null });
  expect(measure({ ...radar, product: "GCOV" }).error).toBeTruthy();
});

it("requires both gallery passes to have a usable HH image", () => {
  const passes = [{ date: dates[1], hh_url: "/a", polarizations: "HH" }, { date: dates[3], hh_url: "/b", polarizations: "HH+HV" }];
  expect(measure({ passes })).toMatchObject({ a: passes[0], b: passes[1] });
  expect(measure({ passes: [passes[0], { ...passes[1], hh_url: null }] }).error).toBeTruthy();
});

it("uses matched finite profile points, retaining zeros and ignoring unmeasured gaps", () => {
  const profile = { dates: dates.slice(0, 2), los_mm: [[0, 0, null, 0], [2, -4, 100, null]], vertical_mm: [[0], [17]] };
  expect(profileChange(profile, { motion: "los" })).toMatchObject({ median: -1, count: 2, total: 4, vertical: false });
  expect(profileChange(profile)).toMatchObject({ median: 17, vertical: true });
  expect(profileChange(profile, { from: dates[5] }).error).toBeTruthy();
  expect(profileChange({ ...profile, vertical_mm: [[null], [1]] }).error).toBeTruthy();
});

it("starts What changed on the manually chosen reference and live slider dates", () => {
  const open = vi.fn();
  const ws = {
    v: { site, shownDate: dates[10] }, sel: { siteBefore: dates[4] }, ui: { overlayOpacity: 0.7 },
    images: { comparison: { from: dates[0], to: dates[6] } },
  };
  render(createElement(Analysis, { ws, open }));
  expect(screen.getByLabelText("From")).toHaveValue(dates[4]);
  expect(screen.getByLabelText("To")).toHaveValue(dates[10]);
  fireEvent.click(screen.getByRole("button", { name: "Apply dates to map" }));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ from: dates[4], to: dates[10], layer: "water", opacity: 0.7 }));
});

const changeStory = {
  saw: { moments: [
    { stat: "rate", start: dates[0], end: dates[10] },
    { stat: "change", start: dates[2], end: dates[10] },
    { stat: "change", start: dates[5], end: dates[6] },
  ] },
};

it("keeps the explicitly selected date pair ahead of the suggested story or automatic reference", () => {
  const ws = {
    v: { site, shownDate: dates[10], activeStory: {}, storyDetail: changeStory },
    sel: {}, images: {}, ui: {},
  };
  expect(storyPair(changeStory, dates[6])).toEqual({ from: dates[5], to: dates[6] });
  expect(defaultPair(ws)).toEqual({ from: dates[2], to: dates[10], metric: "water_pct" });
  expect(defaultPair({ ...ws, sel: { siteBefore: dates[4] } }).from).toBe(dates[4]);
  expect(defaultPair({ ...ws, images: { comparison: { from: dates[8] } } }).from).toBe(dates[8]);
  expect(defaultPair({ ...ws, v: { ...ws.v, activeStory: null } }).from).toBe(dates[8]);
  expect(defaultPair({ ...ws, sel: { catalogOpen: true } })).toEqual({});
  expect(defaultPair({ ...ws, v: { landSite: {} }, land: { compared: { from: dates[0], to: dates[1] } } }))
    .toEqual({ from: dates[0], to: dates[1] });
});

it("surfaces skipped radar modes, switches presets and never computes a rejected pair", () => {
  const ws = { v: { site, shownDate: dates[10], activeStory: {}, storyDetail: changeStory }, sel: {}, images: {}, ui: {} };
  const open = vi.fn();
  render(createElement(Analysis, { ws, open }));
  const from = screen.getByLabelText("From");
  expect(from).toHaveValue(dates[2]);
  expect(from.options[9].text).toContain("different radar mode");
  fireEvent.change(from, { target: { value: dates[9] } });
  expect(screen.getByText(/Radar modes differ/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Apply dates to map" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Share this result" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Previous comparable pass" }));
  expect(from).toHaveValue(dates[8]);
  fireEvent.click(screen.getByRole("button", { name: "Full record" }));
  expect(from).toHaveValue(dates[0]);
  fireEvent.click(screen.getByRole("button", { name: "Story dates" }));
  expect(from).toHaveValue(dates[2]);
  fireEvent.click(screen.getByRole("button", { name: "Apply dates to map" }));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ from: dates[2], to: dates[10] }));
});

it("flags missing data separately from a different mode", () => {
  const notes = referenceNotes({ ...site, observations: observations.slice(1) }, dates[10], "water_pct");
  expect(notes.get(dates[0])).toBe("missing reading");
  expect(notes.get(dates[1])).toBe("different radar mode");
  expect(notes.get(dates[2])).toBe("");
  expect(notes.get(dates[10])).toBe("same pass");
});

it("still lets readers inspect two validated images in incompatible modes without sharing a difference", () => {
  const available = scenes.map((s) => ({ ...s, quality: "validated", image_url: "/images/" + s.date }));
  const ws = {
    v: { site: { ...site, scenes: available }, shownDate: dates[10] },
    sel: { siteBefore: dates[9] }, images: {}, ui: {},
  };
  const open = vi.fn();
  render(createElement(Analysis, { ws, open }));
  expect(screen.getAllByText("validated")).toHaveLength(2);
  expect(screen.getByText(/Radar modes differ/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Share this result" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Inspect images only" }));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ from: dates[9], to: dates[10] }));
});

it("keeps sharing and applying a preview separate and reachable by keyboard", async () => {
  const user = userEvent.setup();
  const shareResult = vi.fn();
  const applyResult = vi.fn();
  const ws = {
    v: { site, shownDate: dates[10], activeStory: {}, storyDetail: changeStory },
    sel: {}, images: {}, ui: {}, data: {}, act: { shareResult, applyResult },
    draft: { view: { site: "floodplain", from: dates[2], to: dates[10], layer: "water" } },
  };
  render(createElement(ResearchBar, { ws }));
  await user.click(screen.getByRole("button", { name: "What changed?" }));
  expect(await screen.findByText(/too little history to judge/)).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("On map");
  fireEvent.click(screen.getByRole("button", { name: "Previous comparable pass" }));
  expect(screen.getByRole("status")).toHaveTextContent(`Preview · ${dates[8]} → ${dates[10]}`);
  expect(screen.getByRole("status")).toHaveTextContent(`Closing keeps ${dates[2]} → ${dates[10]} on the map.`);
  expect(screen.getByText(/same ground/)).toHaveTextContent("all 11 passes. It covers 92% of the study box.");
  expect(screen.getByText(/per estimated pass/)).toHaveTextContent("±0.6 percentage points per estimated pass and ±1.2 points for this change");
  expect(screen.getByLabelText("To").options[9].text).toContain("different radar mode");
  screen.getByLabelText("To").focus();
  await user.tab();
  expect(screen.getByRole("button", { name: "Share this result" })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(applyResult).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(shareResult).toHaveBeenCalledWith({
    site, metric: "water_pct", pixels: undefined,
    view: expect.objectContaining({ from: dates[8], to: dates[10], layer: "water" }),
  });
  await user.tab();
  expect(screen.getByRole("button", { name: "Apply dates to map" })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(applyResult).toHaveBeenCalledWith(shareResult.mock.calls[0][0].view);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("enables sharing only for a completed pixel comparison with eligible pixels", async () => {
  const passes = dates.slice(0, 3).map((date, i) => ({ date, hh_url: "/hh-" + i }));
  const place = { slug: "island", name: "Island", passes };
  const result = { commonPixels: 100, totalPixels: 100, brighter: 2, darker: 0, land: 80, shift: 0.149, changedPct: 2.5 };
  const shareResult = vi.fn();
  const ws = {
    v: { landSite: place }, sel: {}, ui: {}, act: { shareResult },
    land: { compared: { from: dates[0], to: dates[2] }, removeShift: true,
      maps: { get: vi.fn().mockResolvedValueOnce(result).mockResolvedValueOnce({ land: 0 }) } },
  };
  render(createElement(Analysis, { ws, open: vi.fn() }));
  const share = screen.getByRole("button", { name: "Share this result" });
  expect(share).toBeDisabled();
  expect(await screen.findByText(/2 of 80 counted/)).toBeInTheDocument();
  expect(screen.getByText(/smoothed HH/)).toHaveTextContent("+0.15 dB");
  fireEvent.click(share);
  expect(shareResult).toHaveBeenCalledWith({
    site: place, pixels: result, metric: undefined,
    view: expect.objectContaining({ place: "island", from: dates[0], to: dates[2], layer: "change", removeShift: true }),
  });
  fireEvent.change(screen.getByLabelText("From"), { target: { value: dates[1] } });
  expect(share).toBeDisabled();
  expect(await screen.findByText(/No eligible pixels/)).toBeInTheDocument();
  expect(share).toBeDisabled();
});
