import { STATUS_LABEL } from "../services/landchange.js";
import "./story-reading.css";

const month = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { month: "short", year: "numeric", timeZone: "UTC" });

/** "HH and HV", "HH only" or "HH; HV on 5 of them", counted from the passes. */
function channels(passes) {
  const hv = passes.filter((p) => /HV/.test(p.polarizations ?? "HH+HV")).length;
  if (hv === passes.length) return "HH and HV";
  return hv === 0 ? "HH only" : `HH; HV on ${hv} of them`;
}

export function LandChangeCallout({ lookFor, changeShown = false, onToggleChange }) {
  return (
    <>
      {lookFor && <p className="land-observation">{lookFor}</p>}
      {onToggleChange && (
        <button type="button" className="btn btn-link land-change-toggle" onClick={onToggleChange}>
          {changeShown ? "View radar images" : "Show the change map"}
        </button>
      )}
    </>
  );
}

/**
 * One land-change place in words: what was reported there, what to look
 * for, and where the images come from. The images are on the map; their
 * dates, layers and change map are in the dock under it (LandPlayer), so
 * nothing here changes while a time-lapse plays. `embedded` (inside a
 * story) keeps the image notes while the story shows the callout and controls.
 */
export default function LandChangePanel({ site, onBack, changeShown = false, onToggleChange = null, embedded = false }) {
  const { event, passes } = site;
  const first = passes[0]?.date;
  const last = passes[passes.length - 1]?.date;

  return (
    <article className={`panel detail land-reading${embedded ? " detail-embedded" : ""}`} aria-label={site.name}>
      {!embedded && (
        <>
          <button type="button" className="btn btn-link" onClick={onBack}>
            ← All places
          </button>
          <p className="muted small detail-meta">
            {site.kind} · {site.region}
            {site.status !== "visible" && (
              <>
                {" "}
                <span className={`badge land-badge-${site.status}`}>{STATUS_LABEL[site.status]}</span>
              </>
            )}
          </p>
        </>
      )}
      {embedded ? <p><strong>{site.headline}.</strong> {site.story}</p> : <h2>{site.headline}</h2>}
      {!embedded && (
        <LandChangeCallout lookFor={site.look_for} changeShown={changeShown} onToggleChange={onToggleChange} />
      )}
      {event && (
        <section className="land-event small">
          <h3>Reported event · {event.date}</h3>
          <p>{event.label}</p>
          <p className="muted">Radar brightness alone cannot confirm the cause.</p>
        </section>
      )}

      <details className="sources small">
        <summary>About these images</summary>
        {!embedded && <p>{site.story}</p>}
        {!embedded && first && (
          <p className="muted land-record">
            {passes.length} passes · {month(first)} – {month(last)} · {channels(passes)}
          </p>
        )}
        <p className="muted">
          NISAR backscatter (GCOV) uses the same track and frame <code>{site.frame}</code> for every pass.
          Each pixel spans about {site.pixel_m} m. In radar images, red shows HH, green shows HV and blue
          shows HH/HV. Gray indicates missing HV. Provisional data.
        </p>
        {site.sources?.length > 0 && (
          <ul>
            {site.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </details>
    </article>
  );
}
