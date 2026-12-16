/* Image preloading, so the map and players only show frames that are ready. */

// Give up waiting on an image after this long (slow or stuck requests).
export const LOAD_TIMEOUT_MS = 8000;

// Recently used frames stay decoded. Bound both bookkeeping and pixel memory,
// since a global browse image can be much larger than a study site's frame.
const cache = new Map();
const MAX_ENTRIES = 128;
const MAX_DECODED = 48;
const MAX_PIXELS = 24 * 1024 * 1024;
const decoded = new Map();
let pixels = 0;

function forget(url) {
  pixels -= decoded.get(url)?.size ?? 0;
  decoded.delete(url);
  cache.delete(url);
}

function retain(url, img) {
  const size = (img.naturalWidth || 0) * (img.naturalHeight || 0);
  if (size > MAX_PIXELS) return;
  decoded.set(url, { img, size });
  pixels += size;
  while (decoded.size > MAX_DECODED || pixels > MAX_PIXELS) {
    const first = decoded.keys().next().value;
    pixels -= decoded.get(first).size;
    decoded.delete(first);
  }
}

/**
 * Load and decode `url` once; resolves when it's ready to draw, or when it
 * failed or timed out (so callers never wait forever).
 */
export function loadImage(url) {
  if (!url) return Promise.resolve();
  const existing = cache.get(url);
  if (existing) {
    cache.delete(url);
    cache.set(url, existing);
    return existing;
  }
  let complete;
  const promise = new Promise((resolve) => { complete = resolve; });
  cache.set(url, promise);
  if (cache.size > MAX_ENTRIES) forget(cache.keys().next().value);
  const img = new Image();
  const finish = (ok) => {
    if (!complete) return;
    clearTimeout(timer);
    img.onerror = img.onload = null;
    if (cache.get(url) === promise) {
      if (ok) retain(url, img);
      else forget(url);
    }
    complete();
    complete = null;
  };
  // Keep the deadline through decode, including browsers where decode hangs.
  const timer = setTimeout(() => finish(false), LOAD_TIMEOUT_MS);
  img.onload = async () => {
    try {
      await img.decode?.();
      finish(true);
    } catch {
      finish(false);
    }
  };
  img.onerror = () => finish(false);
  img.src = url;
  return promise;
}
