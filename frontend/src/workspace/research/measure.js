export const metrics = {
  water_pct: ["Open water", "%", "percentage points", "Smooth surfaces can look like water. Wind and vegetation can hide it."],
  hv_db: ["HV backscatter", "dB", "dB", "Structure and moisture both affect brightness. This is not a crop yield estimate."],
  hh_db: ["HH backscatter", "dB", "dB", "Brightness can change with surface roughness, moisture and viewing geometry."],
  los_mm: ["Line-of-sight displacement", "mm", "mm", "Relative motion along the radar line of sight. Atmospheric delay and loss of coherence affect the result. Vertical motion requires additional assumptions."],
};

const usable = (s) => (s.valid_pct == null || (Number.isFinite(s.valid_pct) && s.valid_pct > 0 && s.valid_pct <= 100))
  && !["invalid", "failed"].includes(s.quality);
export const ordered = (record) => [...(record?.scenes ?? record?.passes ?? [])].sort((a, b) => a.date.localeCompare(b.date));

export function measuresOf(site) {
  return Object.keys(metrics).filter((id) =>
    site.product === (id === "los_mm" ? "GUNW" : "GCOV") &&
    site.observations?.some((o) => o.metric === id && (!o.source || o.source === "nisar")));
}

// Only NISAR values with the expected physical unit are interchangeable.
// Never let a field observation or conflicting duplicate overwrite one.
function valuesByDay(site, metric) {
  const points = new Map();
  for (const row of site.observations ?? []) {
    if (row.metric !== metric || (row.source && row.source !== "nisar") || !Number.isFinite(row.value)) continue;
    if (row.unit && row.unit !== metrics[metric]?.[1]) continue;
    if (metric === "water_pct" && (row.value < 0 || row.value > 100)) continue;
    const key = row.observed_on;
    points.set(key, points.has(key) && points.get(key) !== row.value ? null : row.value);
  }
  return points;
}

/** A preview is a single observation, independent of the comparison's compatibility. */
export function passReading(site, metric, date) {
  return valuesByDay(site, metric).get(date);
}

const medianOfSorted = (xs) => (xs[Math.floor(xs.length / 2)] + xs[Math.floor((xs.length - 1) / 2)]) / 2;

export function selectedMetric(site, layer) {
  const metric = { water: "water_pct", hh: "hh_db", hv: "hv_db" }[layer];
  const choices = measuresOf(site);
  return choices.includes(metric) ? metric : site.story_metric ?? choices[0];
}

// A fitted rate or single reading isn't a difference between two passes.
export function storyPair(story, date) {
  const moments = story?.saw?.moments ?? [];
  const hero = moments[story?.hero_moment ?? 0];
  const pairs = [hero, ...moments].filter((m) => m?.stat === "change" && m.start < m.end);
  const m = pairs.find((m) => m.end === date) ?? pairs[0];
  return m && { from: m.start, to: m.end };
}

/** One default for the dock, map and research dialog. Explicit dates always win. */
export function defaultPair(ws) {
  if (ws.v.landSite) return ws.land.compared;
  const { site, shownDate: to, activeStory, storyDetail } = ws.v;
  if (!site || ws.sel.catalogOpen) return {};
  const metric = selectedMetric(site, ws.sel.siteLayer);
  const explicit = ws.sel.siteBefore ?? ws.images.comparison?.from;
  const story = activeStory && storyPair(storyDetail, to);
  const from = explicit ?? (story?.to === to ? story.from : measure(site, null, to, metric).a?.date);
  return { from, to, metric };
}

// Both the picker and the numeric result must agree on usable passes.
function passProblem(s, target, gallery, metric, points) {
  if (!usable(s)) return "no usable coverage";
  if (gallery) return s.hh_url && (!s.polarizations || s.polarizations.includes("HH")) ? "" : "no HH data";
  if (!Number.isFinite(points.get(s.date))) return "missing reading";
  if (metric === "los_mm") return "";
  if (!s.mode || !target?.mode) return "mode unknown";
  return s.mode === target.mode ? "" : "different radar mode";
}

/** A concise reason to show beside incompatible dates before they're picked. */
export function referenceNotes(site, end, metric) {
  const scenes = ordered(site);
  const target = scenes.find((s) => s.date === end);
  const points = valuesByDay(site, metric);
  return new Map(scenes.map((s) => [s.date, s.date === end ? "same pass" : passProblem(s, target, site.passes, metric, points)]));
}

// Never substitute a different day for an explicitly selected observation.
export function measure(site, start, end, metric = site.story_metric ?? measuresOf(site)[0]) {
  const scenes = ordered(site);
  const points = valuesByDay(site, metric);
  const gallery = Boolean(site.passes);
  const b = end ? scenes.find((s) => s.date === end) : scenes.at(-1);
  const compatible = (s) => !passProblem(s, b, gallery, metric, points);
  const a = start ? scenes.find((s) => s.date === start) : scenes.findLast((s) => s.date < b?.date && compatible(s));
  const pair = { a, b, metric };
  if (!b || !usable(b)) return { ...pair, error: "The selected pass has no usable coverage." };
  if (!gallery && !measuresOf(site).includes(metric)) return { ...pair, error: "No comparable metric is defined for this record." };
  if (metric === "water_pct" && site.footprint?.status !== "ok") {
    return { ...pair, error: "A sufficient shared footprint is required to compare open water." };
  }
  if (!a || a.date === b.date) return { ...pair, error: "Choose two distinct passes with compatible measurements." };
  if (!usable(a)) return { ...pair, error: "The reference pass has no usable coverage." };
  if (gallery && (!compatible(a) || !compatible(b))) return { ...pair, error: "Both dates need HH data." };
  if (!gallery && (!Number.isFinite(points.get(a.date)) || !Number.isFinite(points.get(b.date)))) {
    return { ...pair, error: "A measurement is missing or inconsistent. Choose another pair." };
  }
  if (!compatible(a) || !compatible(b)) return { ...pair, error: "Radar modes differ or are unknown. Inspect the images visually or choose a comparable pass." };
  if (gallery) return pair;
  const delta = points.get(b.date) - points.get(a.date);
  // Earlier observations can alternate acquisition modes. Compare only
  // matching modes at exactly the same spacing, regardless of intervening passes.
  const first = Math.min(Date.parse(a.date), Date.parse(b.date));
  const elapsed = Math.abs(Date.parse(a.date) - Date.parse(b.date));
  const days = elapsed / 86400000;
  const other = [];
  const earlier = new Map();
  for (const s of scenes) {
    const time = Date.parse(s.date);
    if (time > first || !compatible(s)) continue;
    const value = points.get(s.date);
    if (earlier.has(time - elapsed)) other.push(Math.abs(value - earlier.get(time - elapsed)));
    earlier.set(time, value);
  }
  other.sort((x, y) => x - y);
  const n = other.length;
  const median = n >= 4 ? medianOfSorted(other) : null;
  const estimated = metric === "water_pct" ? [a, b].filter((s) => site.footprint.estimated?.includes(s.date)).length : 0;
  const bound = site.footprint?.uncertainty_pp;
  const uncertainty = !estimated ? 0 : Number.isFinite(bound) && bound >= 0 ? estimated * bound : null;
  const notable = uncertainty != null && median > 0 && Math.abs(delta) > Math.max(2 * median, uncertainty);
  return { ...pair, delta, days, before: points.get(a.date), after: points.get(b.date), n, median, notable, uncertainty };
}

/** Median signed change at matched profile points only. Missing samples are gaps. */
export function profileChange(profile, selected = {}) {
  const { dates } = profile;
  const from = selected?.from ?? dates[0];
  const to = selected?.to ?? dates.at(-1);
  const vertical = selected?.motion !== "los";
  const rows = vertical ? profile.vertical_mm : profile.los_mm;
  const a = rows?.[dates.indexOf(from)];
  const b = rows?.[dates.indexOf(to)];
  if (!a || !b || from === to) return { error: "Select two distinct profile dates with measurements." };
  const values = [];
  a.forEach((x, i) => {
    if (Number.isFinite(x) && Number.isFinite(b[i])) values.push(b[i] - x);
  });
  if (!values.length) return { error: "No profile points have measurements on both dates." };
  values.sort((x, y) => x - y);
  return { from, to, vertical, count: values.length, total: a.length, median: medianOfSorted(values) };
}

export function windowPair(record, since, until) {
  const options = ordered(record).filter((s) => (!since || s.date >= since) && (!until || s.date <= until));
  return options.length < 2 ? null : [options[0].date, options.at(-1).date];
}
