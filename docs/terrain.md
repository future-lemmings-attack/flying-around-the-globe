# Terrain

The mountains of the globe are real geometry. The heights come from `terrain.bin` of the
[Earth package](earth-assets.md), and the same samples answer how high the ground is under a
given place.

## Files

| File                                | Role                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `src/earth/terrain.ts`              | `createGlobeGeometry()`, `raiseTerrain()`, `smoothSurface()`, `SurfaceRadius` |
| `src/earth/assets.ts`               | `decodeTerrain()` checks the length and reads the samples                     |
| `src/earth/surface.ts`              | `createSwappableSurface()`: the ground that can be replaced                   |
| `src/earth/terrainDetail.ts`        | `createTerrainDetail()`: downloads and swaps the terrain of 4K                |
| `src/scale.ts`                      | `TERRAIN_HEIGHT`, `TERRAIN_SMOOTHING`                                         |
| `src/earth/material.ts`             | `RELIEF_STRENGTH` and the direction of the light                              |
| `src/earth/shaders/earth.frag.glsl` | `slopeToLight()`: the shading                                                 |
| `src/main.ts`                       | Raises the terrain and gives its height to the shadows and the plane          |
| `tests/terrain.test.ts`             | Vertices, seam, poles, height, plane and shadows                              |
| `tests/terrain-flight.test.ts`      | Height of the plane and of the trails along a route                           |
| `e2e/terrain.e2e.ts`                | Shading, visible shadow, loading and the probe                                |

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
- The plane uses its smoothed version, see [below](#flying-above-the-terrain).
- Without the Earth package there are no heights. The globe of `earth.png` is smooth, and
  `start()` uses a function that always returns `RADIUS`.

## Flying above the terrain

`smoothSurface(surfaceRadius)` returns a function of the same kind, which tells the weighted
average of the ground within `TERRAIN_SMOOTHING` (0.4 units). In every frame `start()` puts the
plane `FLIGHT_ALTITUDE` (0.52) above this average.

- **Why an average:** directly above the mesh the fastest plane would climb and sink with up to
  2 units per second, and it would shake. With the average it is about 0.4, and the climb starts
  before the mountain.
- **Only the place counts:** there is no state and no time in it, so the height is the same from
  every direction and with every frame rate. The 64 sample points are fixed directions in space,
  not north and east, so there is no jump at the date line or at a pole.
- **Clearance:** a narrow ridge is higher than the average around it. In the real data the middle
  of the plane stays about 0.4 units or more above the ground.
- **Even height:** farther than 0.4 units from land the plane is exactly 0.52 above the sea.
- **The trail and the smoke** start at the plane and keep their world coordinates. Each point of
  the trail therefore stays above the terrain of its own place. Do not move old points with the
  height of the plane, or the trail would sink into the mountain behind it.
- **The camera** keeps about 4.5 units from the sphere and looks at the plane, so the plane stays in the
  middle. Above high mountains it looks up to 6% larger.
- **The clouds** keep their height, so above mountains the plane is higher than the clouds. It
  still pushes them away, because only the angle counts there.

## Shading

The camera is tilted by only 25°, so the shape alone would hardly be visible. The fragment
shader makes the slopes lighter on one side and darker on the other. The light comes from the
[Sun](day-night.md). Closer than 30° to overhead the shading gets weaker, and right under the Sun
there is none. A globe without a Sun uses the side opposite to `SHADOW_CONFIG` everywhere.

- Flat ground keeps the colour of the maps.
- Water is not shaded. The grid is coarse, so it also raises a little water at the shores.
- North does not exist at a pole, so the shading fades out there.

## Detail terrain of 4K

Every flight starts on `terrain.bin`. While the visible level is 4K or higher, the game downloads two
optional files after the first frame and after the water: `terrain-1024x512.bin`, a grid of
1025 × 513 samples, and `terrain-normal-4096x2048.webp`, whose red and green channels hold the
east and north parts of the normals (128 is 0). They are swapped in together.

- **Mesh:** `createGlobeGeometry(DETAIL_GRID)` and `raiseTerrain()` with `normals: false`, about
  1.05 million triangles. The vertex normals are not needed, and calculating them would make
  the swap longer.
- **Light:** `setTerrainNormals()` makes the shader use the normal map instead of the mesh
  normals, with `DETAIL_RELIEF_STRENGTH`, because its slopes are much steeper.
- **Height:** `createSwappableSurface()` gives the shadows, rivers, city names and the pin the
  new ground at once. The smoothed height of the plane moves in `TERRAIN_BLEND_SECONDS`.
- **Going below 4K,** by hand or automatically, cancels the download or restores the base terrain
  and frees the detail.
- **Failure:** the base terrain stays. The download is tried again at the next change to 4K;
  there is no timed retry.

## Terrain tiles of 8K and 16K

At 8K and 16K the globe is split into 16 × 8 tiles of 22.5°. The tiles near the place the
camera looks at are drawn above the detail terrain of 4K with more cells and a finer normal
map. They need that terrain, and a package that lists all 256 files of the level,
`terrain-tiles/{8k|16k}/{row}-{column}.bin` and `.webp`.

| File                        | Role                                                            |
| --------------------------- | --------------------------------------------------------------- |
| `src/earth/tiles.ts`        | Layout, the choice of tiles and the blend of their borders      |
| `src/earth/tileMesh.ts`     | Meshes, the height query, hiding the globe below, the materials |
| `src/earth/terrainTiles.ts` | Downloads, blending, release and retry                          |

- **Which:** `selectTiles()` takes the tiles within 22° of a point 5° ahead of the plane, at
  most 16. A tile is released beyond 30°. Two tiles are downloaded at a time.
- **Blend:** a new tile starts on the High ground and reaches its heights in
  `TILE_BLEND_SECONDS`. The vertex shader and `vertexWeight()` have the same rule.
- **Borders:** an edge has the smaller blend of its two tiles, a corner the smallest of four,
  and a pole the smallest of its row. A neighbour of another level counts as missing. So there
  is no gap.
- **Globe:** `groupByTile()` orders its triangles by tile, and `showTiles()` leaves out the
  covered ones. The material of the globe is a list while something is hidden.
- **Height:** `overlay()` of the surface gives shadows, rivers, names and the pin the tile
  ground. The flight height stays on the High surface.
- **Rivers:** only the points in changed tiles are moved, at most every 0.1 s. Above 16K tiles
  the points are closer together.
- **Failure:** the place stays on the High ground. The tile is tried again after 30 s, then
  after twice as long, up to 5 minutes.
- **Leaving 8K and 16K** blends the tiles out and frees them. Removing the detail terrain
  frees them at once.

## Tuning

- **`TERRAIN_HEIGHT`:** the plane reaches 0.2 units below its middle in a roll. While the
  highest terrain is below the difference from `FLIGHT_ALTITUDE`, 0.32, no smoothing can lead it
  into the ground; the `AC7` test checks it. Higher mountains also cut more of the flat shadows.
- **`TERRAIN_SMOOTHING`:** a larger circle gives a calmer flight, but less room above narrow
  ridges. `tests/terrain-flight.test.ts` checks both.
- **`RELIEF_STRENGTH`:** 0 turns the shading off. From about 3 the steepest slopes are black.

## Tests with the real package

Some tests in each file read `local-assets/earth-v1.3.0/terrain.bin`. They are skipped if it is
missing, so also in CI, where artificial grids check the same rules.
