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
      const res = await fetch("/api/pilot/" + name, { signal, cache: "no-store" });
      if (!res.ok || !res.headers.get("content-type")?.includes("json"))
        throw Object.assign(new Error("Private feed unavailable"), {
          disabled: [403, 404].includes(res.status) || res.ok,
        });
      const data = await res.json();
      return { ...data, received: Date.now() };
    },
  });
}
