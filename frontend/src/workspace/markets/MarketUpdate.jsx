import { useMarketFeeds } from "./useMarketFeeds.js";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/api.js";
import { sitesQuery, siteQuery } from "../../services/queries.js";
import { dateLabel, delta, events } from "./model.js";
import { releases, snapshot } from "./intelligence.js";

export default function MarketUpdate({ market }) {
  // A standalone security study has no commodity price or supply releases to track.
  if (!new URLSearchParams(market.search).has("commodity")) return null;
  return <BenchmarkUpdate market={market} />;
}

function BenchmarkUpdate({ market }) {
  const { id, price, last, pass } = market;
  const feed = useMarketFeeds();
  const params = new URLSearchParams(market.search);
  const code = params.get("country");
  const q = useQuery({
    queryKey: ["market", id],
    queryFn: async ({ signal }) => (await api.get("/api/markets/" + id, { signal })).data,
    staleTime: 90000,
    retry: 1,
  });
  const sites = useQuery({ ...sitesQuery(), enabled: !!pass });
  const site = useQuery(siteQuery(pass ? (sites.data?.find((s) => s.slug === pass)?.id ?? null) : null));
  const [day, value] = q.data?.points?.at(-1) || [];
  const latest = site.data?.observations
    ?.filter((o) => o.metric === "water_pct")
    .map((o) => o.observed_on)
    .sort()
    .at(-1);
  const published = events.filter(
    (e) => e.goods.includes(id) && (!code || e.iso.includes(code)) && e.day > market.snapshot,
  );
  const updates = [];
  if (day && last && day >= last && price) {
    updates.push(
      day === last && value === price
        ? "Latest price unchanged · " + dateLabel(day)
        : delta(value, price) + " since saved · " + dateLabel(last, false) + " → " + dateLabel(day),
    );
  } else if (q.isError || (day && last && day < last)) updates.push("Price update unavailable");
  if (latest && latest > market.snapshot) updates.push("New NISAR pass · " + dateLabel(latest));
  if (published.length) updates.push("New event · " + published.at(-1).title);
  const changed = Object.entries(releases(id, feed.data?.data)).filter(
    ([k, when]) => market.releases?.[k] && when > market.releases[k],
  );
  if (changed.length)
    updates.push(
      "Updated · " +
        changed.map(([name, when]) => name + " " + (when.length === 7 ? when : dateLabel(when))).join(", "),
    );
  else if (snapshot > market.snapshot) updates.push("Supply data updated · " + dateLabel(snapshot));
  return updates.length ? <p className="small">{updates.join(" · ")}</p> : null;
}
