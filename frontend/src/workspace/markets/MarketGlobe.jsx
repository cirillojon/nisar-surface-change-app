import { useEffect, useRef } from "react";
import { Cartesian3, EllipsoidalOccluder } from "cesium";
import DetailedGlobe from "../../components/DetailedGlobe.jsx";
import { MarketPins } from "./MarketPins.jsx";

function GlobeLayer({ scene, pins, observation, regional }) {
  useEffect(() => {
    // Only adjust the base imagery. The source measurements keep their colors.
    const base = scene.imageryLayers.get(0);
    base.brightness = observation ? 0.6 : regional ? 0.62 : 0.79;
    base.saturation = observation ? 0.48 : regional ? 0.4 : 0.73;
    scene.requestRender();
  }, [scene, observation, regional]);
  const subscribe = (update) => {
    const occluder = new EllipsoidalOccluder(scene.globe.ellipsoid, scene.camera.positionWC);
    const positions = new Map();
    const move = () => {
      occluder.cameraPosition = scene.camera.positionWC;
      update(
        (site) => {
          if (!positions.has(site)) positions.set(site, Cartesian3.fromDegrees(site.longitude, site.latitude));
          const position = positions.get(site);
          return occluder.isPointVisible(position) && scene.cartesianToCanvasCoordinates(position);
        },
        scene.canvas.clientWidth,
        scene.canvas.clientHeight,
      );
    };
    move();
    return scene.postRender.addEventListener(move);
  };
  return <MarketPins {...pins} subscribe={subscribe} />;
}

export default function MarketGlobe({ pins, ...props }) {
  const camera = useRef(props.homeView);
  return (
    <DetailedGlobe
      {...props}
      overviewCamera={camera}
      namesShown={false}
      renderOverlay={(scene) => (
        <GlobeLayer scene={scene} pins={pins} regional={!!props.focusBbox} observation={!!props.sceneOverlay} />
      )}
    />
  );
}
