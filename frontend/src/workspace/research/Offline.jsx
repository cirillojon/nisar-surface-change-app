import { useEffect, useState } from "react";
import { clearOffline, savedViews, saveOffline, supported } from "./offline.js";

export default function Offline({ ws, open, online }) {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (supported()) savedViews().then((list) => { if (active) setItems(list); })
      .catch(() => { if (active) setError("Unable to read this browser’s offline storage."); });
    return () => { active = false; };
  }, []);
  async function update(clear) {
    setError("");
    setBusy(true);
    setConfirm(false);
    setStatus(clear ? "Clearing…" : "Saving evidence…");
    try {
      if (clear) await clearOffline();
      // The lazy research bundle can load after the browser's resource timing
      // buffer fills with map tiles, before the service worker takes control.
      setItems(clear ? [] : await saveOffline(ws, import.meta.url));
      setStatus(clear ? "Offline copies cleared. Notebook entries are unchanged." : "Saved for offline use.");
    } catch (e) {
      setStatus("");
      setError("Could not update offline evidence. " + e.message);
    } finally { setBusy(false); }
  }
  if (!supported()) return <p>Offline access requires a production build in a browser with service workers and local storage enabled, on HTTPS or localhost.</p>;
  return <>
    <h3>On this device</h3>
    <p>Recent study imagery is cached as you browse. Keep a view here to revisit its selected passes and evidence from the workspace without a connection.</p>
    <p>Base maps, external browse images, 3D terrain and live searches need a connection. This browser may reclaim storage. Export your notebook for a lasting backup.</p>
    {ws.draft?.view.catalog && <p>Only catalog results and available app-hosted images are saved. External browse images require internet access.</p>}
    {ws.draft ? <button onClick={() => update(false)} disabled={!online || busy}>Save for offline use</button>
      : <p>Select a place, area or completed profile to keep it here.</p>}
    <p role="status">{status}</p>
    {error && <p role="alert">{error}</p>}
    {items.map((item) => <article key={item.saved}>
      <h3>{item.title}</h3>
      <p>{item.evidence?.label} {item.evidence?.display} · Saved {new Date(item.saved).toLocaleString()}</p>
      <p>{item.evidence?.source}</p>
      <button onClick={() => open({ ...item.view, mapView: online ? item.view.mapView : "2d" })}>Open saved view</button>
    </article>)}
    {confirm ? <><p>This removes all downloaded evidence and cached workspace files in this browser.</p>
      <button onClick={() => update(true)}>Remove offline copies</button><button onClick={() => setConfirm(false)}>Cancel</button></>
      : <button onClick={() => setConfirm(true)} disabled={busy || !online}>Clear offline data</button>}
  </>;
}
