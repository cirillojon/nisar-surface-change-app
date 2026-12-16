import { mercY } from "../../services/regions.js";

// Match the displayed Web Mercator ImageOverlay. Coordinates refer to
// centers of cells in the exported HH grid, not native SAR sensor samples.
export function displayCell([w, s, e, n], { width, height }, { latitude, longitude }) {
  if (longitude < w || longitude > e || latitude < s || latitude > n) return null;
  const u = (longitude - w) / (e - w);
  const v = (mercY(n) - mercY(latitude)) / (mercY(n) - mercY(s));
  const x = Math.min(width - 1, Math.floor(u * width));
  const y = Math.min(height - 1, Math.floor(v * height));
  return y * width + x;
}

function gridPoint([w, s, e, n], { width, height }, column, row) {
  const longitude = w + (e - w) * column / width;
  const y = mercY(n) + (mercY(s) - mercY(n)) * row / height;
  return { latitude: Math.atan(Math.sinh(y * Math.PI / 180)) * 180 / Math.PI, longitude };
}

export function cellCenter(bbox, grid, i) {
  return gridPoint(bbox, grid, i % grid.width + 0.5, Math.floor(i / grid.width) + 0.5);
}

export function countedExtent(bbox, grid) {
  if (!grid?.countedBounds) return null;
  const [left, top, right, bottom] = grid.countedBounds;
  const nw = gridPoint(bbox, grid, left, top);
  const se = gridPoint(bbox, grid, right, bottom);
  return [[se.latitude, nw.longitude], [nw.latitude, se.longitude]];
}

// Cut each frame at one screen-space line. Panning past the line must
// make an entire image visible (or invisible), never duplicate the two.
export function splitClip(left, right, cut, first) {
  const percent = right > left ? Math.max(0, Math.min(100, (cut - left) * 100 / (right - left))) : 0;
  return first ? `inset(0 ${100 - percent}% 0 0)` : `inset(0 0 0 ${percent}%)`;
}
