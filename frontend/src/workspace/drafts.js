// What "Save" puts in My findings: a draft finding built from what the
// workspace shows. Pure functions of the data passed in, so the workspace
// supplies the selection and these decide the wording and evidence.

import { footprintText } from "../services/chain.js";
import { CHANGED_DB, STATUS_LABEL } from "../services/landchange.js";
import { LAYERS } from "../services/layers.js";
import { formatAmount } from "../services/measurements.js";
import { validCamera } from "./investigation.js";
import { backgrounds } from "./mapTools.js";
import { measure, metrics, selectedMetric, storyPair } from "./research/measure.js";

export const LAYER_LABEL = {
  ...Object.fromEntries(Object.entries(LAYERS).map(([id, l]) => [id, l.label])),
  change: "Change map",
};

const dayFmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export const fmtDay = (iso) => (iso ? dayFmt.format(new Date(`${iso}T00:00:00Z`)) : "");

export const nisarSource = (product, frame) =>
  `NASA/ISRO NISAR L2 ${product}${frame ? `, track/frame ${frame}` : ""}, via ASF DAAC`;

const metricOf = (changeType, id) => changeType?.metrics.find((m) => m.id === id);
const passesIn = (site, start, end) => (site?.scenes ?? []).filter((p) => p.date >= start && p.date <= end);
const modesOf = (passes) => [...new Set(passes.map((p) => p.mode).filter(Boolean))].join(", ") || null;
// The open-water series leaves out what some pass didn't image; say so.
const footprintFor = (site, metric) => (metric === "water_pct" ? footprintText(site?.footprint) : null);

const rounded = (n) => Number(n.toFixed(2));
const reading = (value, unit) => rounded(value) + (unit === "%" ? unit : " " + unit);

function summarizePair(site, draft, metric, authored = false) {
  const { view, evidence } = draft;
  const { a, b, before, after, delta, error, uncertainty } = measure(site, view.from, view.to, metric);
  if (a) evidence.reference = [a.date, a.mode, a.quality, a.valid_pct != null && a.valid_pct + "% valid", a.granule_id].filter(Boolean).join(" · ");
  if (b) Object.assign(evidence, { quality: b.quality, coverage: b.valid_pct, granule: b.granule_id });
  if (error) {
    evidence.comparisonNote = "Visual comparison only. " + error;
    return;
  }
  const [label, unit, changeUnit, caveat] = metrics[metric];
  evidence.readings = `${a.date} · ${reading(before, unit)} → ${b.date} · ${reading(after, unit)}`;
  evidence.comparisonNote = [caveat, uncertainty > 0 && `Combined footprint uncertainty for this pair is about ±${rounded(uncertainty)} percentage points.`].filter(Boolean).join(" ");
  if (!authored) {
    evidence.label = label;
    evidence.display = (delta > 0 ? "+" : "") + reading(delta, changeUnit);
    evidence.footprint = footprintFor(site, metric);
  }
}

/** A snapshot uses exactly the same quantity and exclusions as the analysis. */
export function addPairEvidence(ws, draft, { metric, pixels } = {}) {
  const { view, evidence } = draft;
  if (view.mapView !== "3d" && ws.ui?.basemap && ws.ui.basemap !== "labels") {
    view.basemap = ws.ui.basemap;
    evidence.background = backgrounds[view.basemap]?.[1];
  }
  if (!view.from || !view.to || view.catalog) return;
  const site = ws.v.site;
  if (site && view.site) {
    summarizePair(site, draft, metric ?? selectedMetric(site, view.layer));
  } else if (view.place && view.layer === "change") {
    const result = pixels ?? ws.land.change.result;
    const ready = pixels || (!ws.land.change.pending && result?.from === view.from && result.to === view.to);
    if (ready && result.land > 0) {
      evidence.label = `Eligible pixels with HH change over ${CHANGED_DB} dB`;
      evidence.display = rounded(result.changedPct) + "%";
      evidence.readings = `${result.brighter + result.darker} of ${result.land.toLocaleString("en-US")} eligible pixels · ${result.brighter} brighter · ${result.darker} darker`;
      evidence.footprint = `${rounded(100 * result.commonPixels / result.totalPixels)}% covered on both dates. Likely water on both dates excluded.`;
    } else {
      evidence.label = "HH change";
      evidence.display = ready && result.land === 0 ? "No eligible overlap" : "Unavailable at capture";
    }
    evidence.comparisonNote = "Moisture, snow and roughness can also change the radar return. Brightness alone cannot establish the cause.";
  }
}

// Read the camera only when the user saves or shares. A default fit needn't
// make a simple page address contain coordinates.
export function captureFraming(ws, draft) {
  const view = { ...draft.view };
  const snapshot = { ...draft, view, evidence: { ...draft.evidence } };
  const mapView = ws.globeShown ? "3d" : "2d";
  // Keep a restored frame exactly as saved until the next settled gesture.
  // Leaflet rounds its center to the viewport’s pixel grid on resize.
  const camera = view.camera ?? ws.sel?.camera ?? ws.refs.cameraRef?.current?.();
  if (validCamera(camera, mapView)) Object.assign(view, { camera, mapView });
  if (draft.kind === "moment" && ws.ui) {
    Object.assign(view, { opacity: ws.ui.overlayOpacity, evidenceOpen: ws.sel.evidenceOpen });
    if (view.site && view.from && view.from === ws.sel.previewDate) view.previewDate = view.from;
    if (mapView === "2d" && ws.ui.basemap !== "labels") {
      view.basemap = ws.ui.basemap;
      snapshot.evidence.background = backgrounds[view.basemap]?.[1];
    }
  }
  if (draft.kind === "view" && view.site && !view.from && !view.catalog && ws.v.activeStory) {
    const pair = storyPair(ws.v.storyDetail, view.date);
    if (pair && pair.to === view.date) {
      Object.assign(view, pair);
      Object.assign(snapshot.evidence, { start: pair.from, end: pair.to });
      addPairEvidence(ws, snapshot);
    }
  }
  return snapshot;
}

/**
 * A curated story's moment at a study site (from its panel, its chart or the tour).
 * `changeType` is the site's change type; `siteLayer` the layer on the map.
 */
export function momentDraft({ site, changeType, siteLayer, storyTitle, moment, index }) {
  if (!site) return null;
  const metric = site.story_metric;
  const passes = passesIn(site, moment.start, moment.end);
  const layer = moment.layer ?? siteLayer;
  const draft = {
    kind: "moment",
    title: `${site.name}: ${moment.title}`,
    notes: "",
    source: { slug: site.slug, moment: index, story: storyTitle },
    view: { mode: "stories", site: site.slug, name: site.name, date: moment.focus ?? moment.end, layer, layerLabel: LAYER_LABEL[layer] },
    evidence: {
      label: metricOf(changeType, metric)?.label,
      display: moment.display,
      detail: moment.detail,
      caption: moment.caption,
      start: moment.start,
      end: moment.end,
      passes: `${passes.length} ${passes.length === 1 ? "pass" : "passes"}`,
      mode: modesOf(passes),
      footprint: footprintFor(site, metric),
      source: nisarSource(site.product, site.frame),
    },
  };
  if (moment.stat === "change" && moment.start < moment.end && draft.view.date === moment.end) {
    Object.assign(draft.view, { from: moment.start, to: moment.end });
    summarizePair(site, draft, metric, true);
  }
  return draft;
}

/**
 * A gallery place's story moment or view: the two dates its change map compares.
 * `layer` and `dates` are what its player shows (null: the place's defaults);
 * `story` is the place's curated story, if it has one.
 */
export function placeDraft({ place, kind, layer: shownLayer, dates, story }) {
  if (!place) return null;
  const layer = shownLayer ?? "color";
  const from = dates?.from ?? place.suggested?.[0];
  const to = dates?.to ?? place.suggested?.[1];
  return {
    kind,
    title: place.name,
    notes: "",
    source: kind === "moment" ? { slug: place.slug, moment: null, story: story?.title } : null,
    view: { mode: story ? "stories" : "investigate", place: place.slug, name: place.name, from, to, layer, layerLabel: LAYER_LABEL[layer] },
    evidence: {
      label: place.headline,
      display: STATUS_LABEL[place.status] ?? place.status,
      caption: place.look_for,
      start: from,
      end: to,
      source: nisarSource("GCOV", place.frame),
      limits: place.event ? [`Reported event (not a NISAR measurement): ${place.event.label}, ${place.event.date}`] : [],
    },
  };
}

/**
 * Whatever is on the map now ("Save view"): a gallery place, a study site on
 * a date, a drawn line or an area, in that order. Null when nothing is.
 */
export function viewDraft({
  place, placeLayer, placeDates, placeStory,
  site, scene, changeType, siteLayer, siteHasStory,
  profileLine, aoi, areaSeries,
}) {
  if (place) return placeDraft({ place, kind: "view", layer: placeLayer, dates: placeDates, story: placeStory });
  if (site && scene) {
    const selectedMetric = { hh: "hh_db", hv: "hv_db", water: "water_pct" }[siteLayer];
    const observations = (site.observations ?? []).filter((o) => !o.source || o.source === "nisar");
    const metric = selectedMetric && observations.some((o) => o.metric === selectedMetric)
      ? selectedMetric : site.story_metric ?? changeType?.metrics[0]?.id;
    const value = observations.find((o) => o.metric === metric && o.observed_on === scene.date)?.value;
    const unit = metricOf(changeType, metric)?.unit;
    return {
      kind: "view",
      title: `${site.name}, ${fmtDay(scene.date)}`,
      notes: "",
      view: { mode: siteHasStory ? "stories" : "investigate", site: site.slug, name: site.name, date: scene.date, layer: siteLayer, layerLabel: LAYER_LABEL[siteLayer] },
      evidence: {
        label: metricOf(changeType, metric)?.label,
        display: value == null ? null : formatAmount(value, unit),
        date: scene.date,
        coverage: scene.valid_pct,
        mode: scene.mode,
        quality: scene.quality,
        granule: scene.granule_id,
        footprint: footprintFor(site, metric),
        source: nisarSource(site.product, site.frame),
      },
    };
  }
  if (profileLine) {
    return {
      kind: "view",
      title: "Height profile along my line",
      notes: "",
      view: { mode: "investigate", line: profileLine, name: "A line you drew" },
      evidence: {
        caption: "Height change along the line from NISAR interferogram pairs, computed when the line was drawn.",
        source: "NASA/ISRO NISAR L2 GUNW, via ASF DAAC",
      },
    };
  }
  if (aoi) {
    return {
      kind: "view",
      title: aoi.label ?? (aoi.drawn ? "My drawn area" : "Area around a map click"),
      notes: "",
      view: {
        mode: "investigate",
        bbox: aoi.bbox,
        name: aoi.label ?? (aoi.drawn ? "An area you drew" : "An area around a map click"),
        ...(aoi.label ? { label: aoi.label } : {}),
      },
      evidence: {
        caption: "NISAR passes over this area, as listed by NASA's catalog (CMR) when it was opened; values come from the passes you viewed.",
        date: areaSeries?.date ?? null,
        source: areaSeries?.product ? `NASA CMR search, NISAR ${areaSeries.product}` : "NASA CMR search",
      },
    };
  }
  return null;
}
