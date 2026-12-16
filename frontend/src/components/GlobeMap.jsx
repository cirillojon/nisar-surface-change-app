import { lazy, useRef, useState } from "react";

const Overview = lazy(() => import("./globe/OverviewGlobe.jsx"));
const Detailed = lazy(() => import("./DetailedGlobe.jsx"));

// Start a featureless view without the tile engine. Once the user has
// entered a detailed view, keep its camera and cache until they leave 3D.
export default function GlobeMap(props) {
  const overviewCamera = useRef(props.homeView);
  const needsDetail = Boolean(props.focusBbox || props.drawing || props.orbit || props.heatmap || props.onPointerMove
    || props.sceneOverlay || props.footprintOverlay || props.regionLayers || props.studyLayers || props.referencePoint);
  const [detailed, setDetailed] = useState(needsDetail);
  if (needsDetail && !detailed) setDetailed(true);
  if (detailed || needsDetail) return <Detailed {...props} overviewCamera={overviewCamera} />;
  return <Overview {...props} overviewCamera={overviewCamera} onDetail={() => setDetailed(true)} />;
}
