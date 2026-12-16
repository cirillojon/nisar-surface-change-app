import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import DateField from "../../components/DateField.jsx";
import { assetUrl } from "../../services/api.js";
import { profileJobQuery, profileQuery, siteQuery } from "../../services/queries.js";
import { CHANGED_DB, WATER_DB } from "../../services/landchange.js";
import { ensureLayer, LAYERS } from "../../services/layers.js";
import { defaultPair, measure, measuresOf, metrics, ordered, profileChange, referenceNotes, storyPair, windowPair } from "./measure.js";

const fmt = (x) => Number.isFinite(x) ? Number(x.toFixed(2)).toString() : "Unknown";
const signed = (x) => (x > 0 ? "+" : "") + fmt(x);
const pct = (x) => Number.isFinite(x) ? fmt(x) + "%" : "unknown";

function usePixelChange(ws, { a, b }, enabled) {
  const { maps, removeShift } = ws.land ?? {};
  return useQuery({
    enabled,
    queryKey: ["pixel-change", a?.hh_url, b?.hh_url, removeShift, ws.data?.landChange?.db_range],
    queryFn: async () => {
      const result = await maps.get(a, b, removeShift);
      if (result.error) throw new Error(result.error);
      return result;
    },
    gcTime: 0,
  });
}

function PixelChange({ query, removeShift }) {
  const { data, isError, refetch } = query;
  if (isError) return <p role="alert">Couldn’t read aligned HH imagery. <button onClick={() => refetch()}>Retry</button></p>;
  if (!data) return <p role="status">Comparing pixels…</p>;
  if (!data.land) return <p>No eligible pixels overlap. Change cannot be estimated.</p>;
  return <>
    <strong className="rs-number">{pct(data.changedPct)} <small>of eligible pixels changed by more than {CHANGED_DB} dB</small></strong>
    <p>{(data.brighter + data.darker).toLocaleString()} of {data.land.toLocaleString()} counted · {data.brighter.toLocaleString()} brighter · {data.darker.toLocaleString()} darker</p>
    <p>The threshold uses smoothed HH brightness{removeShift ? " after removing the median shift of " + signed(data.shift) + " dB" : " with the background shift included"}. Individual grid readings can differ.</p>
  </>;
}

function Difference({ result, site }) {
  const { metric, before, after, delta, notable } = result;
  const [label, unit, deltaUnit] = metrics[metric];
  const suffix = unit === "%" ? unit : " " + unit;
  const footprint = site.footprint;
  return <>
    <strong className="rs-number">{signed(delta)} <small>{deltaUnit}</small></strong>
    <p>{label} · {fmt(before)}{suffix} → {fmt(after)}{suffix}</p>
    {notable && <b className="rs-flag">Unusually large change</b>}
    {metric === "water_pct" && <p>
      We compare the same ground imaged on all {footprint.passes ?? site.scenes.length} passes.
      {Number.isFinite(footprint.pct_of_box) && <> It covers <strong>{pct(footprint.pct_of_box)}</strong> of the study box.</>}
      {footprint.pct_of_box < 100 && " Hatched areas are excluded."}
    </p>}
  </>;
}

function DifferenceLimits({ result, site }) {
  const { metric, delta, n, days, median, uncertainty } = result;
  return <>
    {uncertainty == null && <p>Footprint uncertainty is unknown. This pair cannot be flagged.</p>}
    {uncertainty > 0 && <p>Footprint uncertainty is about ±{fmt(site.footprint.uncertainty_pp)} percentage points per estimated pass
      and ±{fmt(uncertainty)} points for this change.{Math.abs(delta) <= uncertainty && " This difference lies within that range."}</p>}
    {median > 0 ? <p>Typical {days}-day change was {fmt(median)} {metrics[metric][2]} (median magnitude of {n} earlier pairs). We flag changes above twice that magnitude and any stated footprint uncertainty.</p>
      : <p>{n < 4
        ? `There is too little history to judge whether this change is unusual. We need four earlier pairs ${days} days apart.`
        : "We can’t judge whether this change is unusual because the median change for earlier pairs was zero."}</p>}
  </>;
}

function PassImage({ site, scene, layer }) {
  const [failed, setFailed] = useState(false);
  const url = assetUrl(scene.image_url);
  const gray = Boolean(site.passes && scene.polarizations && !scene.polarizations.includes("HV"));
  const { data, isPending } = useQuery({
    queryKey: ["image-layer", url, layer, gray],
    queryFn: () => ensureLayer(url, layer, { gray }),
    staleTime: Infinity,
    retry: false,
  });
  if (failed) return <p className="rs-warn">Image unavailable</p>;
  const label = data && layer !== "color" ? LAYERS[layer].label : "Source image";
  return <>
    <img alt={site.name + " on " + scene.date + " · " + label} src={data || url} onError={() => setFailed(true)} />
    <small>{label}{isPending && layer !== "color" && " · Rendering layer…"}</small>
  </>;
}

function ReportActions({ ws, result, view, open, site, pixels }) {
  const map = ws.draft?.view ?? defaultPair(ws);
  const story = ws.v.activeStory && !map.catalog && storyPair(ws.v.storyDetail, map.date);
  const from = map.from ?? (story?.to === map.date ? story?.from : undefined);
  const to = map.to ?? map.date;
  const onMap = [map.place && map.layer !== "change" ? null : from, to].filter(Boolean).join(" → ");
  const sameDates = view.from === from && view.to === to;
  const same = sameDates && (!map.layer || map.layer === view.layer);
  return <div className="rs-actions">
    <div role="status">
      <strong>{same ? "On map" : "Preview"} · {view.from} → {view.to}</strong>
      {!same && <span>Closing keeps {sameDates ? map.layerLabel ?? map.layer : onMap} on the map.</span>}
    </div>
    {!result.error && <button className="rs-share" disabled={Boolean(site.passes && !pixels?.land)}
      onClick={() => ws.act.shareResult({ view, site, metric: result.metric, pixels })}>Share this result</button>}
    <button onClick={() => open(view)}>{result.error ? "Inspect images only" : "Apply dates to map"}</button>
  </div>;
}

function Report({ ws, site, start, end, metric, open, single = false }) {
  const result = measure(site, start, end, metric);
  const { a, b, error } = result;
  const gallery = Boolean(site.passes);
  const pixels = usePixelChange(ws, result, gallery && !error);
  const actionable = !error || (!gallery && a?.image_url && b?.image_url && a.date !== b.date);
  const layer = gallery ? "hh" : { hh_db: "hh", hv_db: "hv", water_pct: "water" }[result.metric] ?? "color";
  const view = { mode: "investigate", mapView: ws.globeShown ? "3d" : "2d", opacity: ws.ui.overlayOpacity, from: a?.date, to: b?.date,
    ...(gallery ? { place: site.slug, layer: "change", removeShift: ws.land.removeShift }
      : { site: site.slug, date: b?.date, layer }) };
  return <>
    {error ? <p className="rs-warn" role="status">{error}</p> : gallery
      ? <PixelChange query={pixels} removeShift={ws.land.removeShift} />
      : <Difference result={result} site={site} />}
    <div className="rs-pair">
      {[a, b].map((s, i) => <figure key={i}>
        <figcaption>{s?.date ?? "No pass"} {s && <span className={s.quality === "provisional" ? "rs-warn" : undefined}>{s.quality ?? "quality unknown"}</span>}</figcaption>
        {s?.image_url && <PassImage key={s.image_url + layer} site={site} scene={s} layer={layer} />}
      </figure>)}
    </div>
    <section className="rs-confidence">
      <h3>Pass coverage and limits</h3>
      {!error && !gallery && <DifferenceLimits result={result} site={site} />}
      {gallery && pixels.data?.land > 0 && <p>Both passes cover {pct(100 * pixels.data.commonPixels / pixels.data.totalPixels)} of the image. Pixels below {WATER_DB} dB on both dates are excluded as likely water. Moisture, snow and roughness can also change brightness.</p>}
      <p>NISAR {site.product ?? "GCOV"} · {site.frame ?? "Frame unavailable"}</p>
      {[a, b].map((s, i) => s && <p key={i}>{s.date} · {Number.isFinite(s.valid_pct) ? pct(s.valid_pct) + " valid coverage" : "coverage unknown"} · {s.mode ?? s.polarizations ?? "mode unavailable"}</p>)}
      {[a, b].some((s) => s?.quality === "provisional") && <p className="rs-warn">Provisional values may change when reprocessed.</p>}
      {!gallery && <p>{metrics[result.metric]?.[3]} {result.metric !== "water_pct" && "Coverage may differ between passes."}</p>}
      <p>These are descriptive differences. They do not establish a cause or statistical significance.</p>
      {(a?.granule_id || b?.granule_id) && <details><summary>Source granules</summary>
        {[a, b].map((s, i) => s?.granule_id && <p key={i}><small>{s.granule_id}</small></p>)}
      </details>}
    </section>
    {actionable && (single ?
      <ReportActions ws={ws} result={result} view={view} open={open} site={site} pixels={pixels.data} /> :
      <button onClick={() => open(view)}>{error ? "Inspect images only" : "View pair on map"}</button>)}
  </>;
}

function Single({ ws, site, open, selection, setSelection }) {
  const scenes = ordered(site);
  const choices = measuresOf(site);
  const [local, setLocal] = useState(null);
  const current = selection ?? local ?? defaultPair(ws);
  const { to: end, metric } = current;
  const update = (change) => (setSelection ?? setLocal)({ ...current, ...change });
  const notes = referenceNotes(site, end, metric);
  const previous = measure(site, null, end, metric);
  const previousDate = previous.error ? null : previous.a?.date;
  const start = current.from ?? previousDate;
  const endNotes = start ? referenceNotes(site, start, metric) : new Map();
  const story = site.passes && site.suggested?.length === 2
    ? { from: site.suggested[0], to: site.suggested[1] } : storyPair(ws.v.storyDetail, end);
  const intervening = previousDate ? scenes.filter((s) => s.date > previousDate && s.date < end) : [];
  const presets = [
    story && [site.passes && !ws.v.story ? "Suggested dates" : "Story dates", story.from, story.to],
    ["Previous comparable pass", previousDate, end],
    ["Full record", scenes[0]?.date, scenes.at(-1)?.date],
  ].filter(Boolean);
  return <>
    <h3>{site.name}</h3>
    <div className="rs-presets segmented" role="group" aria-label="Comparison dates">
      {presets.map(([label, from, to]) => <button key={label} disabled={!from || !to || from === to}
        aria-pressed={Boolean(from && from === start && to === end)}
        onClick={() => update({ from, to })}>{label}</button>)}
    </div>
    <div className="rs-line rs-dates">
      {choices.length > 1 && <label>Measure<select value={metric} onChange={(e) => update({ metric: e.target.value })}>
        {choices.map((id) => <option key={id} value={id}>{metrics[id][0]}</option>)}
      </select></label>}
      <label>From<select value={start ?? ""} onChange={(e) => update({ from: e.target.value })}>
        {!start && <option value="" disabled>Choose a pass</option>}
        {scenes.map((s) => <option key={s.date} value={s.date}>{s.date}{notes.get(s.date) ? " · " + notes.get(s.date) : ""}</option>)}
      </select></label>
      <label>To<select value={end} onChange={(e) => {
        const to = e.target.value;
        update({ to, from: start ?? measure(site, null, to, metric).a?.date });
      }}>
        {scenes.map((s) => <option key={s.date} value={s.date}>{s.date}{endNotes.get(s.date) ? " · " + endNotes.get(s.date) : ""}</option>)}
      </select></label>
    </div>
    {previousDate && (intervening.length > 0 || notes.get(start)) && <p className="rs-skip">
      Previous comparable pass · {previousDate}
      {intervening.map((s) => <span key={s.date}>{s.date} · {notes.get(s.date)}</span>)}
    </p>}
    {start && start > end && <p className="rs-warn">Reverse chronology · the change runs from the later date to the earlier one.</p>}
    <Report ws={ws} site={site} start={start} end={end} metric={metric} open={open} single />
  </>;
}

function ProfileAnalysis({ ws }) {
  // Observe the job already started by the profile panel, without initiating
  // another request. Results may arrive while this dialog is still open.
  const start = useQuery({ ...profileJobQuery(ws.v.profileLine), enabled: false });
  const status = useQuery({ ...profileQuery(start.data?.id ?? null), enabled: false });
  const job = status.data ?? start.data;
  const r = job?.result;
  const failed = start.isError || status.isError || job?.state === "error";
  const change = r && profileChange(r, ws.sel.profileView);
  return <>
    <h3>Data confidence · GUNW</h3>
    {!r ? <p>{failed ? "No profile is available. See the profile panel for details." : "Waiting for a processed line."}</p> : <>
      {change.error ? <p>{change.error}</p> : <>
        <strong className="rs-number">{signed(change.median)} <small>mm median {change.vertical ? "height" : "line-of-sight"} change</small></strong>
        <p>{change.from} to {change.to} · {change.count} of {change.total} points measured on both dates.</p>
        <p>Motion is relative to the line’s median. {change.vertical ? "Height assumes negligible horizontal movement." : "Positive values indicate motion toward the satellite."}</p>
      </>}
      <p>{r.pairs_used} of {r.pairs_total} interferogram pairs used · {r.chains} connected runs · {r.length_km} km</p>
      {r.chains > 1 && <p>Separate runs are aligned with a straight-line fit at each point. Motion across gaps is uncertain.</p>}
      <p>Frame {r.frame} · Correction applied · {r.corrections ?? "unknown"}</p>
      <p>Typical line-of-sight scatter around a trend is {fmt(r.noise_mm)} mm. This describes the time series and does not give an uncertainty bound on the median change.</p>
      {r.provenance_warnings?.map((warning, i) => <p key={i}>{warning}</p>)}
    </>}
  </>;
}

export function Analysis({ ws, open, selection, setSelection }) {
  const site = ws.v.site ?? ws.v.landSite;
  if (site && !ws.sel.catalogOpen) return <Single ws={ws} site={site} open={open} selection={selection} setSelection={setSelection} />;
  if (ws.v.profileLine) return <ProfileAnalysis ws={ws} />;
  const { observation: o, results } = ws.catalog;
  const dates = o?.dates ?? [];
  const points = o?.series?.points ?? [];
  return <>
    <h3>Data confidence · {o?.product ?? "Catalog"}</h3>
    {results.error ? <p>Search unavailable. Coverage is unknown.</p> : !dates.length ? <p>No pass dates available yet. Check the search window and product.</p> :
      <p>{dates.length} acquisition dates returned · {dates[0]} to {dates.at(-1)}</p>}
    {points.length >= 2 && <p>Soil moisture · {points.map((p) => p.date + " · " + fmt(p.value) + " " + o.series.unit).slice(-2).join(" → ")}</p>}
    <p>Catalog footprints can intersect only part of the box. Browse images and overlapping tiles do not establish a consistent measurement area. Use a study site or gallery place for a matched comparison.</p>
  </>;
}

function Column({ ws, choice, since, until, open, metric }) {
  const query = useQuery(siteQuery(choice.passes ? null : choice.id));
  const site = choice.passes ? choice : query.data;
  if (!site) return query.isError ? <button onClick={() => query.refetch()}>Retry loading this site</button> : <p>Loading passes…</p>;
  const pair = windowPair(site, since, until);
  return pair ? <Report ws={ws} site={site} start={pair[0]} end={pair[1]} open={open} metric={metric} />
    : <p className="rs-warn">Fewer than two passes in this window.</p>;
}

export function Compare({ ws, open, selection }) {
  const options = [...ws.data.sites, ...(ws.data.landChange?.sites ?? []).filter((s) => s.passes?.length)];
  const first = ws.v.site?.slug ?? ws.v.landSite?.slug ?? options[0]?.slug;
  const [choices, setChoices] = useState([first, options.find((s) => s.slug !== first)?.slug]);
  const selected = selection ?? defaultPair(ws);
  const window = selected.from && selected.to ? [selected.from, selected.to].sort() : [];
  const [since, setSince] = useState(window[0] ?? "");
  const [until, setUntil] = useState(window[1] ?? "");
  return <>
    <p>Compare the first and last passes inside a shared window. Actual dates and units can differ across locations.</p>
    <div className="rs-line">
      <DateField label="Start date" value={since} onChange={setSince} />
      <DateField label="End date" value={until} onChange={setUntil} />
      <button onClick={() => { setSince(""); setUntil(""); }}>Full record</button>
      {!!window.length && <button onClick={() => { setSince(window[0]); setUntil(window[1]); }}>Selected dates</button>}
      <button disabled={choices.length >= Math.min(3, options.length)} onClick={() => setChoices([...choices, options.find((s) => !choices.includes(s.slug)).slug])}>Add location</button>
    </div>
    {since && until && since > until && <p role="alert">Choose an end date after the start date.</p>}
    <div className="rs-columns">
      {choices.map((slug, i) => {
        const choice = options.find((s) => s.slug === slug);
        return <article key={i}>
          <label>Location {i + 1}<select value={slug ?? ""} onChange={(e) => setChoices(choices.map((v, j) => i === j ? e.target.value : v))}>
            {!choice && <option value="">Select a location</option>}
            {options.map((s) => <option key={s.slug} value={s.slug} disabled={s.slug !== slug && choices.includes(s.slug)}>{s.name}</option>)}
          </select></label>
          {choice && <Column ws={ws} choice={choice} since={since} until={until} open={open} metric={slug === first ? selected.metric : undefined} />}
          {choices.length > 2 && <button onClick={() => setChoices(choices.filter((_, j) => j !== i))}>Remove location</button>}
        </article>;
      })}
    </div>
  </>;
}
