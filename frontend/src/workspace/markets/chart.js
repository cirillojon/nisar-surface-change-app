import { dayNumber, priceOn } from "./model.js";

// Quote timestamps and image timestamps are independent. Extend the domain if
// the first observation falls on a closed market day, never clamp a quote to it.
export function chartGeometry(points, startDate, endDate) {
  const start = priceOn(points, startDate)?.[0] ?? startDate;
  const first = dayNumber(start);
  const length = dayNumber(endDate) - first || 1;
  const x = (day) => (100 * (dayNumber(day) - first)) / length;
  const visible = points.filter(([day]) => day >= start && day <= endDate);
  const values = visible.map(([, v]) => v);
  const hi = Math.max(...values),
    lo = Math.min(...values);
  const y = (v) => (hi === lo ? 50 : 90 - (80 * (v - lo)) / (hi - lo));
  const levels = !values.length ? [] : hi === lo ? [hi] : [hi, (lo + hi) / 2, lo];
  const coords = visible.map(([day, price]) => (10 * x(day)).toFixed(3) + "," + y(price).toFixed(3));
  let line = "",
    gaps = "";
  coords.forEach((point, i) => {
    const closed = i && dayNumber(visible[i][0]) - dayNumber(visible[i - 1][0]) > 1;
    if (closed) gaps += "M" + coords[i - 1] + "L" + point;
    line += (i && !closed ? "L" : "M") + point;
  });
  const area = coords.length > 1 ? "M" + coords.join("L") + "V100H" + coords[0].split(",")[0] + "Z" : "";
  return { visible, levels, start, x, y, line, gaps, area };
}

// Use the same time scale for pointer selection and the drawn series, even
// where the available passes are irregularly spaced.
export function nearestIndex(positions, percent) {
  let lo = 0,
    hi = positions.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (positions[mid] < percent) lo = mid + 1;
    else hi = mid;
  }
  return lo && percent - positions[lo - 1] <= positions[lo] - percent ? lo - 1 : lo;
}

export function sessionPair(points, day) {
  const prior = priceOn(points, day);
  const next = points.find(([d]) => d > day);
  if (!prior || !next || dayNumber(next[0]) - dayNumber(day) > 7) return null;
  return [prior, next];
}
