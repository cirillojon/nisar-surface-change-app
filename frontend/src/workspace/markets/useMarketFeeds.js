import { api, API_BASE, assetUrl } from "../../services/api.js";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext } from "react";
export const FeedContext = createContext({});
export function useRecords() {
  return useContext(FeedContext);
}
async function getBundle(path, signal) {
  const response = await fetch(path, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error("Market feed unavailable");
  const feed = await response.json();
  if (feed?.version !== 1 || !feed.data || !feed.sources) throw new Error("Invalid market feed");
  return feed;
}

export function useMarketFeeds(active = true, bundle = "feed") {
  return useQuery({
    queryKey: ["market-feeds", bundle],
    enabled: active,
    queryFn: async ({ signal, client, queryKey }) => {
      const path = "/markets/" + bundle + ".json";
      if (!API_BASE) return getBundle(path, signal);
      try {
        return await getBundle(assetUrl("/api" + path), AbortSignal.any([signal, AbortSignal.timeout(15000)]));
      } catch (error) {
        // Keep a newer response in React Query during an outage. Use the
        // packaged snapshot only when this tab has no previous observation.
        if (signal.aborted || client.getQueryData(queryKey)) throw error;
        return { ...(await getBundle(path, signal)), fallback: true };
      }
    },
    staleTime: 120000,
    refetchInterval: 300000,
    retry: 1,
  });
}

export function useBenchmark(id, enabled) {
  return useQuery({
    queryKey: ["market", id],
    queryFn: async ({ signal }) => (await api.get("/api/markets/" + id, { signal })).data,
    enabled,
    staleTime: 90000,
    refetchInterval: 120000,
    retry: 1,
  });
}
