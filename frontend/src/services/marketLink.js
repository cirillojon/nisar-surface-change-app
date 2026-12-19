// Only restore known market parameters. Notes and saved prices never enter the URL.
const keys = [
  "commodity",
  "space",
  "contract",
  "studyMode",
  "vs",
  "weekend",
  "inspect",
  "maturity",
  "span",
  "group",
  "brief",
  "briefView",
  "topic",
  "reports",
  "farMonth",
  "filter",
  "order",
  "desk",
  "focus",
  "sub",
  "path",
  "origin",
  "event",
  "country",
  "date",
  "range",
  "scope",
  "view",
  "browse",
  "layer",
  "cam",
  "point",
  "buyer",
  "rank",
  "origins",
  "traffic",
  "item",
  "lens",
  "field",
  "report",
  "compare",
  "q",
  "quote",
];

export function marketLink(search) {
  const raw = new URLSearchParams(search);
  const next = new URLSearchParams({ mode: "markets" });
  for (const key of keys) {
    const value = raw.get(key);
    if (value && value.length <= 128) next.set(key, value);
  }
  return "/workspace?" + next;
}
