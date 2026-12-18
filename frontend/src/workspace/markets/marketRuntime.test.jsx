import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useMarketFeeds } from "./useMarketFeeds.js";
import { usePilot } from "./usePilot.js";

vi.mock("../../services/api.js", () => ({
  API_BASE: "https://api.example.com",
  assetUrl: (path) => "https://api.example.com" + path,
  api: {},
}));

function mount(query) {
  const client = new QueryClient();
  return renderHook(query, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

const bundle = (value) => Response.json({ version: 1, data: { value }, sources: {} });
afterEach(() => vi.unstubAllGlobals());

test("a cold outage uses the bundled snapshot and the next check recovers", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
    .mockResolvedValueOnce(bundle(1))
    .mockResolvedValueOnce(bundle(2));
  vi.stubGlobal("fetch", request);
  const { result } = mount(() => useMarketFeeds(true, "desk"));
  await waitFor(() => expect(result.current.data?.fallback).toBe(true));
  expect(request.mock.calls.map(([path]) => path)).toEqual([
    "https://api.example.com/api/markets/desk.json",
    "/markets/desk.json",
  ]);
  await act(async () => { await result.current.refetch(); });
  expect(result.current.data.data.value).toBe(2);
  expect(result.current.data.fallback).toBeUndefined();
});

test("an outage never replaces a newer result with the shipped data", async () => {
  const request = vi.fn().mockResolvedValueOnce(bundle(42)).mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", request);
  const { result } = mount(() => useMarketFeeds());
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  await act(async () => { await result.current.refetch(); });
  expect(result.current.isError).toBe(true);
  expect(result.current.data.data.value).toBe(42);
  expect(request.mock.calls.every(([url]) => url === "https://api.example.com/api/markets/feed.json")).toBe(true);
});

test("the board uses the API origin and cannot reuse a browser-cached response", async () => {
  const request = vi.fn().mockResolvedValue(Response.json({ quotes: {} }));
  vi.stubGlobal("fetch", request);
  const { result } = mount(() => usePilot("board", true));
  await waitFor(() => expect(result.current.data?.received).toBeGreaterThan(0));
  expect(request).toHaveBeenCalledWith("https://api.example.com/api/pilot/board",
    expect.objectContaining({ cache: "no-store" }));
});
