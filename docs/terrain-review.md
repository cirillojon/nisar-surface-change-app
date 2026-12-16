# Terrain investigation at Mount Etna

## Decision

Keep the workspace's smooth globe and label it clearly. Real elevation gives the Etna image useful context, especially around the summit. A static surface model cannot tell us which features changed on either radar date. Quantitative inspection should continue to operate in the native radar grid.

## What was tested

A local, offline experiment uses Etna's June 17 and October 27, 2026 HH passes from the gallery and the same `changeMap` calculation as the app. The two 225 × 225 images cover [14.9632, 37.69978, 15.0768, 37.79022] in west, south, east, north order. The experiment lets the reader switch between flat and raised surfaces, either source image, the full change gradient, the counted subset and elevation alone. Lighting affects the apparent brightness. Neither lighting nor viewing angle enters the measurement.

The elevation source is the [Copernicus GLO-90 digital surface model](https://registry.opendata.aws/copernicus-dem/). It includes surfaces such as buildings and vegetation. Two adjacent tiles, N37 E014 and N37 E015, span the study area. They were joined at 15° E before bilinear sampling. The north edge of the radar image maps to the north edge of the mesh. The demonstration uses a local approximation for horizontal distances and one meter vertically for one meter horizontally.

| Observation | Result |
| --- | --- |
| Source GeoTIFF bytes for both full tiles | 6,785,379 |
| Approximate study area | 10.0 × 10.04 km |
| Sampled grid | 138 × 110 at about 3 arcseconds |
| Elevations in the sampled area | 1,056 to 3,305 m |
| Relief | 2,249 m |
| Unsigned 16-bit height payload for this positive-elevation crop | 30,360 bytes before compression |
| Original radar count with median shift removed | 271 of 50,622 eligible pixels, or 0.54% |

The initial two sequential tile requests took about 1.65 and 1.26 seconds on one connection. This is a single observation. A cropped grid could avoid that download in the browser. A production format would need signed heights, explicit missing samples and versioned metadata.

Resampling both tiles to square grids of 33, 65, 129 and 257 samples per side, then interpolating back to the same 138 × 110 sample locations, produced 95th-percentile absolute differences of about 23.0, 7.6, 1.7 and 0.2 meters. This measures the cost of resampling the same source. It gives no independent estimate of ground accuracy or of radar registration.

## Conditions for adding relief to the workspace

1. Verify radar alignment at known landmarks and near the tile seam. Check pixel centers, image orientation, missing values, and the conversion from EGM2008 heights to the globe's ellipsoid. Inspect slopes for radar shadow and layover. Repeat at a low-relief site.
2. Evaluate a bounded, cached grid using [Cesium's heightmap provider](https://cesium.com/learn/cesiumjs/ref-doc/CustomHeightmapTerrainProvider.html). Keep it optional and fall back cleanly when a tile is missing or while offline. Avoid a new global terrain service on startup.
3. Change center picking, scale, camera pivot and drawing together. Today these assume an ellipsoid. Drape the study outline, keep markers visible above slopes, and test terrain occlusion. A fixed height offset will cut through Etna.
4. Compare flat and raised views on desktop and a lower-powered touch device. Measure startup, memory, frame time and return to idle. Preserve interruptible camera movement, saved views, exports and the 2D route to exact pixels.
5. Keep the two-dimensional count invariant. Verify both image dimensions and the eligible and changed counts before presenting the relief. The June pass is provisional. A change in brightness alone cannot establish its cause.

Contains modified Copernicus DEM data © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA.
