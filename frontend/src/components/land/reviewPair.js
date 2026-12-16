import { assetUrl } from "../../services/api.js";
import { defaultPair, referenceNotes } from "../../workspace/research/measure.js";

// The 3D handoff and 2D tools require the same two usable images.
export function passPair(ws) {
  if (!ws?.map.sceneOverlay || !(ws.v.site || ws.v.landSite)) return null;
  const gallery = Boolean(ws.v.landSite);
  const record = ws.v.landSite ?? ws.v.site;
  const passes = gallery ? record.passes : record.scenes;
  const { from, to, metric } = defaultPair(ws);
  const a = passes.find((s) => s.date === from);
  const b = passes.find((s) => s.date === to);
  if (!b?.image_url || !record.bbox) return null;
  const layer = gallery ? ws.land.layer : ws.images.siteLayers ? ws.sel.siteLayer : "displacement";
  const mapUrl = gallery ? ws.land.mapUrl : ws.images.mapSiteUrl;
  const first = a?.image_url && assetUrl(a.image_url);
  const second = assetUrl(b.image_url);
  const raw = !mapUrl || layer === "change" || layer === "displacement" || layer === "color";
  // Never compare a color fallback with a derived image while the layer is being drawn.
  const fallback = !raw && (mapUrl(second) === second || (first && mapUrl(first) === first));
  const reason = first && referenceNotes(record, to, metric).get(from);
  return {
    a, b, layer, gallery, fallback, reason, bbox: record.bbox,
    first: !first || raw || fallback ? first : mapUrl(first),
    second: raw || fallback ? second : mapUrl(second),
    canInspect: gallery && !reason && b.hh_url && b.valid_pct !== 0 && !["invalid", "failed"].includes(b.quality),
  };
}
