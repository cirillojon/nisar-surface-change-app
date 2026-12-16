import WorkspaceLayout from "./components/WorkspaceLayout.jsx";
import { useWorkspace } from "./useWorkspace.js";
import { lazy, Suspense } from "react";
import { useLocation } from "react-router-dom";

const Markets = lazy(() => import("./markets/Markets.jsx"));

/**
 * The map workspace. The platform keeps it mounted while docs pages are
 * shown (platform/WorkspaceHost.jsx) so the map and selection survive a
 * trip to the docs. `active` says whether it is the visible route; only
 * then does it read and write `?site=<slug>&date=<YYYY-MM-DD>` in the URL.
 *
 * Its state and behaviour are in useWorkspace.js (and the files it names);
 * its layout in components/WorkspaceLayout.jsx.
 */
export default function WorkspaceApp({ active = true, siteMenu }) {
  const location = useLocation();
  const View = new URLSearchParams(location.search).get("mode") === "markets" ? Markets : StudyWorkspace;
  // Keep the revealed workspace on screen during the router's lazy transition.
  return (
    <Suspense fallback={<p className="pf-loading" role="status">Loading markets…</p>}>
      <View siteMenu={siteMenu} active={active} />
    </Suspense>
  );
}

function StudyWorkspace({ active, siteMenu }) {
  const ws = useWorkspace(active);
  return <WorkspaceLayout ws={ws} siteMenu={siteMenu} />;
}
