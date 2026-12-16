import {
  MathUtils, Mesh, PerspectiveCamera, Raycaster, Scene, ShaderMaterial, Sphere, SphereGeometry,
  SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { GLOBE_HOME } from "../../services/globe.js";

const HOME_RADIUS = 3;
const DEEP_ZOOM = 1.72;

// SphereGeometry's UV midpoint (Greenwich on the equator) lies on +X.
// East points toward -Z. Use the same conversion for picking and the camera.
export function unitPoint(lon, lat) {
  const a = MathUtils.degToRad(lon);
  const b = MathUtils.degToRad(lat);
  return new Vector3(Math.cos(b) * Math.cos(a), Math.sin(b), -Math.cos(b) * Math.sin(a));
}

export function coordinates(point) {
  return {
    lon: MathUtils.radToDeg(Math.atan2(-point.z, point.x)),
    lat: MathUtils.radToDeg(Math.atan2(point.y, Math.hypot(point.x, point.z))),
  };
}

// Light the limb only. The rest of the globe stays legible on every side.
function surface(map) {
  return new ShaderMaterial({
    uniforms: { day: { value: map } },
    vertexShader: `
      varying vec2 texCoord;
      varying vec3 n;
      varying vec3 eye;
      void main() {
        texCoord = uv;
        n = normalMatrix * normal;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      uniform sampler2D day;
      varying vec2 texCoord;
      varying vec3 n;
      varying vec3 eye;
      void main() {
        vec3 normal = normalize(n);
        float edge = 1. - max(0., dot(normal, normalize(eye)));
        vec3 color = texture2D(day, texCoord).rgb * (0.92 + 0.12 * normal.y);
        color = mix(color, vec3(0.12, 0.39, 0.78), 0.7 * pow(edge, 3.5));
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createOverview(canvas, { cameraRef, onDetail, onUnavailable, onPick }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.1, 12);
  camera.position.copy(unitPoint(GLOBE_HOME.lon, GLOBE_HOME.lat)).multiplyScalar(HOME_RADIUS);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = DEEP_ZOOM;
  controls.maxDistance = 6;
  controls.zoomSpeed = 1.6;
  const projection = new Vector3();
  let width, height;
  let pins = [];
  let closed = false;
  let loaded = false;

  function paint() {
    if (closed || !width || !height) return;
    camera.updateMatrixWorld();
    const radius = camera.position.length();
    cameraRef.current = {
      ...coordinates(camera.position),
      height: GLOBE_HOME.height * (radius - 1) / (HOME_RADIUS - 1),
    };
    if (radius <= DEEP_ZOOM + 0.001) onDetail();
    if (!loaded) return;
    renderer.render(scene, camera);
    for (const { el, point } of pins) {
      // A front-facing surface normal points toward the camera.
      el.hidden = point.dot(camera.position) <= 1;
      if (el.hidden) continue;
      projection.copy(point).project(camera);
      const x = (1 + projection.x) * width / 2;
      const y = (1 - projection.y) * height / 2;
      el.hidden = x < 0 || y < 0 || x > width || y > height;
      el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    }
  }

  const compact = canvas.clientWidth < 640 || navigator.connection?.saveData ||
    /^(slow-)?2g$/.test(navigator.connection?.effectiveType);
  const texture = new TextureLoader().load(
    import.meta.env.BASE_URL + (compact ? "earth/opening/surface-1280.webp" : "earth/mobile/surface-2048.webp"),
    () => {
      if (closed) return;
      loaded = true;
      paint();
      canvas.dataset.ready = "true";
    },
    undefined,
    () => { if (!closed) onDetail(); },
  );
  texture.colorSpace = SRGBColorSpace;
  const earth = new Mesh(new SphereGeometry(1, 96, 64), surface(texture));
  scene.add(earth);
  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(0.42 / Math.min(1, camera.aspect)));
    camera.updateProjectionMatrix();
    paint();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener("change", paint);
  resize();

  let down;
  const remember = (e) => { down = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null; };
  function pick(event) {
    if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return;
    const bounds = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera({
      x: (event.clientX - bounds.left) / bounds.width * 2 - 1,
      y: 1 - (event.clientY - bounds.top) / bounds.height * 2,
    }, camera);
    const hit = ray.ray.intersectSphere(new Sphere(new Vector3(), 1), new Vector3());
    if (hit) onPick(coordinates(hit));
  }
  canvas.addEventListener("pointerdown", remember);
  canvas.addEventListener("click", pick);
  canvas.addEventListener("webglcontextlost", onUnavailable);

  return {
    markers(list) {
      pins = list.map(({ el, lon, lat }) => ({ el, point: unitPoint(lon, lat) }));
      paint();
    },
    zoom(scale) {
      camera.position.multiplyScalar(scale);
      controls.update();
    },
    home() {
      controls.reset();
      paint();
    },
    destroy() {
      closed = true;
      observer.disconnect();
      controls.dispose();
      canvas.removeEventListener("pointerdown", remember);
      canvas.removeEventListener("click", pick);
      canvas.removeEventListener("webglcontextlost", onUnavailable);
      texture.dispose();
      earth.geometry.dispose();
      earth.material.dispose();
      renderer.dispose();
    },
  };
}
