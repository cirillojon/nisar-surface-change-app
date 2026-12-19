// Keep the same reset rules for the main address and the sidebar's local selection.
export function applyMarketPatch(next, patch) {
  if (
    [
      "desk",
      "focus",
      "commodity",
      "event",
      "view",
      "country",
      "lens",
      "point",
      "origins",
      "buyer",
      "browse",
      "layer",
    ].some((k) => k in patch)
  )
    next.delete("cam");
  if ("event" in patch || "browse" in patch || "lens" in patch) {
    for (const key of [
      "desk",
      "focus",
      "sub",
      "lens",
      "point",
      "rank",
      "buyer",
      "q",
      "report",
      "field",
      "compare",
      "origins",
      "traffic",
      "item",
    ])
      next.delete(key);
  }
  if (
    "commodity" in patch ||
    "desk" in patch ||
    "focus" in patch ||
    "event" in patch ||
    "contract" in patch
  ) {
    for (const key of [
      "studyMode",
      "path",
      "origin",
      "contract",
      "maturity",
      "vs",
      "weekend",
      "inspect",
      "farMonth",
      "filter",
      "order",
      "group",
      "reports",
      "briefView",
      "topic",
    ])
      next.delete(key);
  }
  if ("point" in patch) {
    next.delete("item");
    next.delete("buyer");
  }
  if ("date" in patch) {
    next.delete("report");
    next.delete("quote");
  }
  for (const [key, value] of Object.entries(patch)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next;
}
