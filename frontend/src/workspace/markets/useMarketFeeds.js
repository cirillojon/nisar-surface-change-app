import { api } from "../../services/api.js";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext } from "react";
export const FeedContext = createContext({});
export function useRecords() {
  return useContext(FeedContext);
}
export function useMarketFeeds(active = true, bundle = "feed") {
  return useQuery({
    queryKey: ["market-feeds", bundle],
    enabled: active,
    queryFn: async ({ signal }) => {
      const response = await fetch("/markets/" + bundle + ".json", { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Market feed unavailable");
      const feed = await response.json();
      if (feed?.version !== 1 || !feed.data || !feed.sources) throw new Error("Invalid market feed");
      return feed;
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
