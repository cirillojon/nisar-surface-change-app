import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";

// Both renderers project the same accessible buttons. Cluster in screen space
// so adjacent events separate naturally when the reader zooms in.
export function MarketPins({ sites, subscribe, highlight, onHighlight, onPick }) {
  const [pins, setPins] = useState([]);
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
          next.push({ site, x, y, group: site.event ? [site.event] : [], width });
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
    <div className="mk-pins" role="group" aria-label="Map markers">
      {pins.map((pin) => {
        const { site, x, y, group, width } = pin;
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
            onClick={() => onPick(site, group)}
          >
            <i aria-hidden="true">{group.length > 1 ? <b>{group.length}</b> : null}</i>
            {(selected || (paired && !collision)) && (
              <span
                className="mk-pin"
                aria-hidden="true"
                data-below={y < 56 || (y < 116 && (x < 160 || x > width - 195)) || Boolean(site.below)}
                style={{ "--shift": Math.max(0, Math.min(100, ((x - 10) / (width - 20)) * 100)) + "%" }}
              >
                {group.find((e) => e.id === highlight)?.title ?? label}
              </span>
            )}
          </button>
        );
      })}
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
