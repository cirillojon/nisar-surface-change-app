import { currentProfile, observations } from "./coverage.js";
import { matching, perps, seriesFor, observationPrices } from "./research.js";
import { useLocation } from "react-router-dom";
import { marketLink } from "../../services/marketLink.js";
import { amount, dateLabel, layers, markets, priceOn } from "./model.js";
import shutdown from "./shutins.json";
import { changePct, climate, mills, releases, subject, season } from "./intelligence.js";

function evidence(view, prices, water) {
  const { id, event, node, code, lens, day, layer, cursor, buyer } = view;
  const { series, share, sourceFor } = view.production;
  const single = view.days?.length === 1 && view.quote;
  const focus =
    single ||
    day ||
    cursor ||
    (node?.series && observationPrices(prices, node)[1]?.[0]) ||
    view.params.get("inspect");
  const quote = focus ? priceOn(prices, focus) : prices.at(-1);
  const [name, , year] = sourceFor(id);
  let comparisonNote;
  let label = markets[id][3] + " · " + year;
  let source = name;
  let date = day;
  if (event) {
    label =
      layers[layer][0] +
      (layer === "radar" && Number.isFinite(water) ? " · " + water.toFixed(1) + "% open water" : "");
    source = "Event · " + dateLabel(event.day);
    if (event.id === "francine") {
      const record = shutdown.find((r) => r.day === (view.report || day)) || shutdown.at(-1);
      comparisonNote = "BSEE · " + dateLabel(record.day) + " · " + record[id] + "% shut in";
    }
    if (event.id === "crush") {
      const [old, current] = mills.values["Tot."].map((v) => v[view.field]);
      comparisonNote =
        "Center-South Brazil · Sep 16–30, 2026 vs 2025 · " +
        (view.field ? "sugar " : "cane ") +
        changePct(current, old);
    }
  } else if (view.desk) {
    label = view.panelTitle;
    source = view.extra?.source || "Markets";
    const signal = view.model.catalog[view.focus] && view.node;
    date = signal?.day?.length === 10 ? signal.day : undefined;
    comparisonNote = signal ? signal.label + " · " + signal.day : view.node?.name;
  } else if (view.extra) {
    const r = view.extra.reports?.find((r) => r.day === cursor);
    label = subject(view).join(" · ");
    source = view.extra.source;
    const sample = node || (lens === "storage" ? view.nodes[0] : null);
    const observed = sample?.day || r?.day;
    date = observed?.length === 10 ? observed : undefined;
    comparisonNote =
      [
        view.extra.origins?.join(" + "),
        node?.product,
        lens === "storage" ? sample?.label : null,
        observed,
        r?.values[id]?.join(" · "),
      ]
        .filter(Boolean)
        .join(" · ") || undefined;
  } else if (lens) {
    label = subject(view).join(" · ");
    if (buyer) {
      const [usd, , tonnes, estimated] = view.product.buyers[code][buyer];
      comparisonNote =
        "$" +
        usd.toLocaleString("en-US") +
        " · " +
        (tonnes ? (estimated ? "≈ " : "") + tonnes.toLocaleString("en-US") + " t" : "weight unavailable");
    }
    source =
      lens === "trade"
        ? "UN Comtrade · " + view.product.product + " · " + view.product.year
        : lens === "ports"
          ? "IMF PortWatch"
          : lens === "conditions"
            ? "ERA5 · NASA FIRMS · GDO"
            : "USDA PSD · " + season(view.records.supply?.[id]?.[1].year);
    date =
      lens === "ports"
        ? node?.end || view.nodes[0]?.end
        : lens === "conditions"
          ? (view.records.conditions || climate).end
          : undefined;
  } else if (code && series[id][code]) label += " · " + share(id, code) + " of world output";
  return {
    label,
    date,
    source,
    comparisonNote,
    readings: quote
      ? markets[id][1] + " · " + amount(quote[1]) + " " + markets[id][2] + " · " + dateLabel(quote[0])
      : "No price on file",
    caption: event ? event.detail : buyer ? "Buyer-reported share of imports by value." : undefined,
  };
}

export default function SaveMarket({ notebook, view, title, query, water, onFeedback }) {
  const { search } = useLocation();
  const { id, event, layer, day, frame } = view;
  const params = new URLSearchParams(search);
  const profile = view.origin || currentProfile(view);
  const instrument =
    profile && !profile.core
      ? observations(profile.key, view.records)
      : view.space === "research" && seriesFor(view.focus, view.records);
  const standalone = view.origin || (instrument && view.desk === "markets" && !params.has("commodity"));
  if (!standalone) params.set("commodity", id);
  if (event) {
    params.set("layer", layer);
    params.set("date", day);
  }
  const research = params.get("space") === "research";
  const study = params.get("studyMode");
  const contract = Object.hasOwn(perps, params.get("contract"))
    ? params.get("contract")
    : matching(seriesFor(view.focus, view.records) ? view.focus : id);
  const derivative = research && ["perp", "weekend"].includes(study);
  const reading = view.model.catalog[view.focus];
  if (research && reading && !study && !params.has("inspect")) params.set("inspect", reading.day);
  const findingTitle = view.origin
    ? view.origin.name + " · " + (view.code || "World")
    : profile
      ? profile.name + " · " + (params.get("sub") || "Overview")
      : view.space === "briefing"
        ? "Briefing · " +
          (params.get("brief") === "market"
            ? markets[id][0]
            : params.get("brief") === "saved"
              ? "Following"
              : "Global")
        : derivative
          ? (study === "weekend" ? "Weekend replay" : "Perpetuals") +
            (Object.hasOwn(perps, contract) ? " · " + contract : "")
          : research && params.get("vs")
            ? (view.focus || markets[id][1]) + " / " + params.get("vs")
            : instrument
              ? view.focus + " · " + view.panelTitle
              : research && !view.focus && !event && !view.code
                ? markets[id][1] +
                  " · " +
                  (study === "curve" ? "Futures curve" : study === "table" ? "Market data" : "Price")
                : markets[id][0] + " · " + (event?.title || title);
  const savedSearch = marketLink(params).split("?")[1];
  const saved = notebook.findings.find((f) => f.kind === "market" && f.market.search === savedSearch);
  const commit = () => {
    if (saved) {
      const { warning } = notebook.removeFinding(saved.id);
      onFeedback(warning || "Removed from My findings");
      return;
    }
    const prices = query.data?.points || [];
    const [last, price] = prices.at(-1) || [];
    const point = instrument && (view.cursor ? priceOn(instrument, view.cursor) : instrument.at(-1));
    const comparison = point && observations(params.get("vs"), view.records)?.find(([d]) => d === point[0]);
    const { id: created, warning } = notebook.commitFinding({
      kind: "market",
      title: findingTitle,
      notes: "",
      market: {
        id: standalone ? profile?.key || view.focus : id,
        search: savedSearch,
        last: derivative || point ? undefined : last,
        price: derivative || point ? undefined : price,
        snapshot: new Date().toISOString().slice(0, 10),
        releases: standalone ? undefined : releases(id, view.records),
        pass: layer === "radar" ? frame.items[day].split("/")[0] : undefined,
      },
      evidence: derivative
        ? {
            label: findingTitle,
            source: "Hyperliquid · local research",
            readings: "Reopen for current contract data",
          }
        : point
          ? {
              label: findingTitle,
              date: point[0],
              source:
                view.records.benchmarks?.[profile?.key]?.source ||
                (view.records.securities?.[view.focus] || view.records.listings?.[profile?.key]
                  ? "Yahoo Finance"
                  : "Published observations"),
              readings:
                (profile?.name || view.focus) +
                " · " +
                amount(point[1]) +
                (profile ? " " + profile.unit : "") +
                (comparison ? " / " + params.get("vs") + " · " + amount(comparison[1]) : ""),
            }
          : evidence(view, prices, water),
    });
    onFeedback(warning || (created ? "Saved to My findings" : "Could not save"));
  };
  const label = saved ? "Saved to My findings" : "Save market view";
  return (
    <button
      type="button"
      className="mr-save-view"
      aria-label={label}
      title={saved ? "Remove from My findings" : "Save to My findings · " + findingTitle}
      aria-pressed={!!saved}
      onClick={commit}
    >
      {saved ? "Remove from My findings" : "Save current view"}
    </button>
  );
}
