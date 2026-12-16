import { latestView } from "./watches.js";

export default function WatchList({ watches, open, online }) {
  const { candidate, items, update, reload, checking, problem, unreadable, readAgain } = watches;
  return <>
    <p>This browser checks watched places when you return. Study and gallery watches use the published record. Drawn boxes query NASA’s catalog for new passes.</p>
    {candidate && <article>
      <h3>{candidate.name}</h3>
      <p>Watch {candidate.product} from {candidate.since}</p>
      <button disabled={unreadable} onClick={() => update(candidate.id, candidate)}>Watch this area</button>
    </article>}
    {problem && <p className="rs-warn" role="alert">{problem}</p>}
    {unreadable && <button onClick={readAgain}>Retry watch storage</button>}
    {!items.length && !candidate && !problem && <p>Select a study site, gallery place or drawn area to start watching.</p>}
    {!!items.length && <button disabled={!online || checking} onClick={reload}>{checking ? "Checking…" : "Refresh watches"}</button>}
    {items.map((w) => {
      const fresh = w.latest > w.since;
      return <article key={w.id}>
        <h3>{w.name}</h3>
        <p>{w.product} · Reviewed through {w.since}</p>
        <p role="status">{w.error ?? (w.checking ? "Checking…" : fresh ?
          <b className="rs-flag">New pass · {w.latest}</b> : "No later dates in the returned record.")}</p>
        {w.partial && <p>Only 50 results returned. Additional dates may exist.</p>}
        <button onClick={() => open(latestView(w))}>{fresh ? "Open new pass" : "Reopen"}</button>
        {fresh && <button disabled={unreadable} onClick={() => update(w.id, { ...w, view: latestView(w), since: w.latest })}>Mark reviewed</button>}
        <button disabled={unreadable} onClick={() => update(w.id)}>Stop watching</button>
      </article>;
    })}
  </>;
}
