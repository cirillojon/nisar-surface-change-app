// Run with npm run atlas when the source art changes. Only the decorative
// globe uses these WebP derivatives. Never transcode measurement rasters.
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const root = "public/earth";
const sources = {
  "surface": "mobile/surface",
  "albedo": "world-v2/albedo",
  "clouds": "world-v2/clouds",
  "clouds-compact": "mobile/clouds",
  "height": "relief/height",
};
await mkdir(root + "/opening", { recursive: true });
const tiers = {
  desktop: { albedo: 1024, lights: 1024, clouds: 1024, water: 2048, height: 2048, normal: 2048,
    detail: 2048, "cloud-detail": 1536, roughness: 1024, "light-detail": 1024 },
  compact: { surface: 1280, "clouds-compact": 1024, lights: 768, water: 1024, height: 1024, normal: 1024 },
};
for (const [tier, maps] of Object.entries(tiers)) {
  for (const [name, width] of Object.entries(maps)) {
    const source = sources[name] ?? "world-v2/" + name;
    const linear = ["water", "normal", "height"].includes(name);
    await sharp(root + "/" + source + "-2048.webp")
      .resize(width)
      .webp({ quality: linear ? 95 : tier === "desktop" ? 86 : 78, effort: 5 })
      .toFile(root + "/opening/" + name + "-" + width + ".webp");
  }
}
await sharp(root + "/reference.png").resize(768).webp({ quality: 72 }).toFile(root + "/opening/preview.webp");
