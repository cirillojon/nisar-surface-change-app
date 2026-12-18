import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CountryFlag } from "./MarketSummary.jsx";
import { areas } from "./model.js";
import { useMap } from "react-leaflet";

// Keep the pin at its projected point. Only the caption can flip or slide.
function positionLabels(layer) {
  const labels = layer.querySelectorAll(".mk-pin");
  if (!labels.length) return;
  const bounds = layer.getBoundingClientRect();
  const controls = layer
    .closest(".map-canvas")
    .querySelectorAll(
      ".leaflet-control, .globe-controls, .mk-navigation, .mk-map-key, .cesium-widget-credits",
    );
  const obstacles = Array.from(controls, (el) => el.getBoundingClientRect()).filter(
    (box) => box.width && box.height,
  );
  const gap = 6;
  for (const label of labels) {
    const { left, top, width: size } = label.parentElement.querySelector("i").getBoundingClientRect();
    const x = left + size / 2;
    const width = label.offsetWidth,
      height = label.offsetHeight;
    const above = top - 10 - height,
      below = top + size + 10;
    const preferred = Math.max(bounds.left + gap, Math.min(x - width / 2, bounds.right - gap - width));
    let best;
    for (const y of label.dataset.below === "true" ? [below, above] : [above, below]) {
      if (y < bounds.top + gap || y + height > bounds.bottom - gap) continue;
      const blocked = obstacles.filter((r) => y < r.bottom + gap && y + height > r.top - gap);
      for (const start of [preferred, ...blocked.flatMap((r) => [r.right + gap, r.left - gap - width])]) {
        if (start < bounds.left + gap || start + width > bounds.right - gap) continue;
        if (blocked.some((r) => start < r.right + gap && start + width > r.left - gap)) continue;
        const distance = Math.abs(start - preferred);
        if (!best || distance < best.distance) best = { start, y, distance };
      }
      if (best?.distance === 0) break;
    }
    label.style.visibility = best ? "" : "hidden";
    if (best) {
      label.style.transform = "translate(" + (best.start - x) + "px," + (best.y - top - size / 2) + "px)";
    }
  }
}

// Both renderers project the same accessible buttons. Cluster in screen space
// so adjacent events separate naturally when the reader zooms in.
export function MarketPins({ sites, subscribe, highlight, onHighlight, onPick }) {
  const [pins, setPins] = useState([]);
  const layer = useRef(null);
  const [nearby, setNearby] = useState([]);
  const chooser = useRef(null);
  function select(e, pin) {
    // Keyboard activation and a hit on painted geometry are unambiguous.
    if (!e.detail || e.target.closest("i") || pin.site.event) return onPick(pin.site, pin.group);
    const box = layer.current.getBoundingClientRect();
    const distance = (p) => Math.hypot(p.x + box.left - e.clientX, p.y + box.top - e.clientY);
    const reach = e.currentTarget.offsetWidth / 2;
    const hits = pins.filter((p) => distance(p) <= reach).sort((a, b) => distance(a) - distance(b));
    const closest = hits[0] || pin;
    const tied = hits.filter((p) => distance(p) - distance(closest) < 4);
    if (tied.length > 1 && tied.every((p) => Object.hasOwn(areas, p.site.id))) {
      setNearby(tied);
      chooser.current.closedBy = "any";
      chooser.current.showModal();
    } else onPick(closest.site, closest.group);
  }
  useLayoutEffect(() => {
    if (layer.current) positionLabels(layer.current);
  }, [pins, highlight]);
  useLayoutEffect(() => {
    const node = layer.current;
    if (!node) return;
    const observer = new ResizeObserver(() => positionLabels(node));
    observer.observe(node);
    for (const el of node
      .closest(".map-canvas")
      .querySelectorAll(".leaflet-control, .mk-map-key, .globe-controls")) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, [sites.length]);
  useEffect(() => {
    if (!sites.length) return;
    let previous = null;
    return subscribe((project, width, height) => {
      const next = [];
      const touch = width <= 760 || window.matchMedia("(pointer: coarse)").matches;
      for (const site of sites) {
        const xy = project(site);
        if (!xy || xy.x < 0 || xy.x > width || xy.y < 0 || xy.y > height) continue;
        const x = Math.round(xy.x),
          y = Math.round(xy.y);
        const near = next.find(
          (other) =>
            Math.hypot(other.x - x, other.y - y) <
            (site.event ? (touch ? 44 : 29) : other.site.radius + site.radius + 3),
        );
        if (near && site.event) near.group.push(site.event);
        else if (!near || site.id === highlight)
          next.push({ site, x, y, group: site.event ? [site.event] : [] });
      }
      const key = next
        .map(({ site, x, y, group }) => [site.id, x, y, width, ...group.map((e) => e.id)])
        .join("|");
      if (previous !== key) setPins(next);
      previous = key;
    });
  }, [sites, subscribe, highlight]);
  if (!sites.length) return null;
  const pinned =
    pins.find(
      ({ site, group }) =>
        site.id === highlight || "group:" + site.id === highlight || group.some((e) => e.id === highlight),
    ) || pins.find(({ site }) => site.leader);
  return (
    <div ref={layer} className="mk-pins" role="group" aria-label="Map markers">
      {pins.map((pin) => {
        const { site, x, y, group } = pin;
        const label = group.length > 1 ? group.length + " events at this zoom" : site.name;
        const selected = pin === pinned;
        const paired = sites.length === 2 && sites.some((p) => p.end);
        const collision =
          paired && pins.some((p) => p !== pin && Math.abs(p.x - x) < 180 && Math.abs(p.y - y) < 50);
        const target = group.length > 1 ? "group:" + site.id : site.id;
        return (
          <button
            key={site.id}
            style={{ left: x, top: y, "--size": site.radius * 2 + "px" }}
            className={"mk-marker" + (site.event ? " mk-diamond" : "")}
            data-linked={selected}
            aria-label={label}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") onHighlight(target);
            }}
            onPointerLeave={() => onHighlight(null)}
            onFocus={() => onHighlight(target)}
            onBlur={() => onHighlight(null)}
            onClick={(e) => select(e, pin)}
          >
            <i aria-hidden="true">{group.length > 1 ? <b>{group.length}</b> : null}</i>
            {(selected || (paired && !collision)) && (
              <span
                className="mk-pin"
                aria-hidden="true"
                data-below={
                  Boolean(site.below) ||
                  pins.some((other) => other.y < y && y - other.y < 54 && Math.abs(other.x - x) < 90)
                }
              >
                {group.find((e) => e.id === highlight)?.title ?? label}
              </span>
            )}
          </button>
        );
      })}
      <dialog ref={chooser} className="fm-nearby" aria-label="Nearby locations">
        <div>
          <header>
            Nearby locations <button onClick={() => chooser.current.close()}>Cancel</button>
          </header>
          {nearby.map(({ site, group }) => (
            <button
              key={site.id}
              onClick={() => {
                chooser.current.close();
                onPick(site, group);
              }}
            >
              <CountryFlag code={site.id} />
              <span>{site.name}</span>
            </button>
          ))}
        </div>
      </dialog>
    </div>
  );
}

export function FlatPins(props) {
  const map = useMap();
  const subscribe = (update) => {
    const move = () => {
      const { x, y } = map.getSize();
      update((site) => map.latLngToContainerPoint([site.latitude, site.longitude]), x, y);
    };
    move();
    map.on("move zoom resize", move);
    return () => {
      map.off("move zoom resize", move);
    };
  };
  // Keep controls out of Leaflet's drag and click event delegation.
  return createPortal(<MarketPins {...props} subscribe={subscribe} />, map.getContainer().parentElement);
}
