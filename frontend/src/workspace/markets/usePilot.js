import { assetUrl } from "../../services/api.js";
import { useQuery } from "@tanstack/react-query";
export function usePilot(name, active) {
  return useQuery({
    queryKey: ["market-pilot", name],
    enabled: active,
    retry: false,
    networkMode: "always",
    refetchInterval: (query) =>
      query.state.error?.disabled ? false : query.state.error ? 60000 : name === "board" ? 4000 : 60000,
    queryFn: async ({ signal }) => {
      const res = await fetch(assetUrl("/api/pilot/" + name), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        cache: name === "board" ? "no-store" : "no-cache",
      });
      if (!res.ok || !res.headers.get("content-type")?.includes("json"))
        throw Object.assign(new Error("Continuous feed unavailable"), {
          disabled: [403, 404].includes(res.status) || res.ok,
        });
      const data = await res.json();
      return { ...data, received: Date.now() };
    },
  });
}
