# Terrain

The mountains of the globe are real geometry. The heights come from `terrain.bin` of the
[Earth package](earth-assets.md), and the same samples answer how high the ground is under a
given place.

## Files

| File                                | Role                                                       |
| ----------------------------------- | ---------------------------------------------------------- |
| `src/earth/terrain.ts`              | `createGlobeGeometry()`, `raiseTerrain()`, `SurfaceRadius` |
| `src/earth/assets.ts`               | `decodeTerrain()` checks the length and reads the samples  |
| `src/scale.ts`                      | `TERRAIN_HEIGHT`                                           |
| `src/earth/material.ts`             | `RELIEF_STRENGTH` and the direction of the light           |
| `src/earth/shaders/earth.frag.glsl` | `slopeToLight()`: the shading                              |
| `src/main.ts`                       | Raises the terrain and gives its height to the shadows     |
| `tests/terrain.test.ts`             | Vertices, seam, poles, height, plane and shadows           |
| `e2e/terrain.e2e.ts`                | Shading, visible shadow, loading and the probe             |

## The grid

`terrain.bin` has 257 rows from north to south and 513 columns from west to east, as
unsigned 16-bit little-endian numbers. Row 0 is the north pole. Column 0 is 180° W and column
512 is 180° E, so both are the date line.

- The open ocean is exactly 0; the depth of the sea is not included.
- The samples are not metres and not proportional to metres. Use them only as relative
  heights.

## Raising the globe

`createGlobeGeometry()` returns a smooth sphere of 512 × 256 segments, so every sample has its
own vertex. `raiseTerrain(geometry, samples)` moves the vertices away from the middle of the
globe, calculates the normals again, and returns `surfaceRadius`. It throws if the number of
the samples is wrong.

The largest possible sample, 65 535, is `TERRAIN_HEIGHT` = 0.3 units above the sea. In the
real data the highest point of the Himalaya is 0.24 and the start in southern Africa 0.11.

The mesh is closed even if the data is not:

- **Date line:** the last column uses the samples of the first one.
- **Poles:** every vertex of a pole uses the first sample of its row.
- **Shared normals:** Three.js calculates the normals of the vertices at the same place
  separately. They get a common normal, otherwise the light would break there.

## Asking for the height

`surfaceRadius(direction)` receives a unit vector, for example `flight.position`, and returns
the distance of the drawn surface from the middle of the globe. Subtract `RADIUS` to get the
height. It allocates nothing and does not change the vector, so it can run in every frame.

It finds the triangle that the graphics card draws and interpolates between its three corners.
The difference from the mesh is below 0.0005 units. Bilinear interpolation would differ by up
to 0.04, half of the height of the shadows. If you change the segments or the diagonal of the
cells, change `surfaceRadius` too; the `AC4` test compares it with the mesh.

- The shadows of the plane and of the clouds use it, see [Surface shadows](shadows.md).
- The plane and its trails do not: they still fly at a fixed distance from the middle of the
  globe. KAN-39 changes this.
- Without the Earth package there are no heights. The globe of `earth.png` is smooth, and
  `start()` uses a function that always returns `RADIUS`.

## Shading

The camera looks straight down, so the shape alone would hardly be visible. The fragment
shader makes the slopes lighter on one side and darker on the other. The light comes from the
side opposite to the shadows (`SHADOW_CONFIG`), everywhere on the Earth.

- Flat ground keeps the colour of the maps.
- Water is not shaded. The grid is coarse, so it also raises a little water at the shores.
- North does not exist at a pole, so the shading fades out there.

## Tuning

- **`TERRAIN_HEIGHT`:** the plane flies at `FLIGHT_ALTITUDE` (0.52) and reaches 0.2 units
  below that in a roll. Until KAN-39 the terrain must stay below the difference, 0.32. The
  `AC7` test checks it. Higher mountains also cut more of the flat shadows.
- **`RELIEF_STRENGTH`:** 0 turns the shading off. From about 3 the steepest slopes are black.

## Tests with the real package

One test in each file reads `local-assets/earth-v1.3.0/terrain.bin`. They are skipped if it is
missing, so also in CI, where artificial grids check the same rules.
