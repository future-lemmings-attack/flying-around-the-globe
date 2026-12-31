# Rivers

The rivers of the world are drawn on the [terrain](terrain.md) unless the player switches them off. All
of them, the Danube too, come from one file of the [Earth package](earth-assets.md),
`rivers/global.geojson`, and are drawn in the same way.

## Files

| File                                | Role                                                      |
| ----------------------------------- | --------------------------------------------------------- |
| `src/earth/rivers.ts`               | `parseRivers()`, `projectRivers()`, `createRiverLayer()`  |
| `src/earth/riverMesh.ts`            | `createRiverMesh()`: the strips and their material        |
| `src/earth/shaders/river.vert.glsl` | Width, depth and the fading at the horizon                |
| `src/earth/shaders/river.frag.glsl` | Colour, with the light of the [Sun](day-night.md)         |
| `src/riverSwitch.ts`                | `createRiverSwitch()`: the "Show rivers" switch           |
| `src/earth/assets.ts`               | `loadRivers()`: the download                              |
| `src/scale.ts`                      | `RIVER_WIDTH`, `RIVER_DEPTH_LEAD`                         |
| `tests/rivers.test.ts`              | Data, lines, Budapest, and the state of the layer         |
| `tests/river-mesh.test.ts`          | The geometry of the strips                                |
| `tests/fixtures/danube.geojson`     | Test sample, see [below](#the-test-sample)                |
| `e2e/river-drawing.e2e.ts`          | The picture: gaps, flicker, width, and what hides a river |
| `e2e/rivers.e2e.ts`                 | The switch, the requests, and the flight without the data |

## From the file to the lines

1. `loader.loadRivers()` downloads the file, about 1.1 MB, and checks it with `parseRivers()`.
   One wrong entry refuses the whole file, like in the list of the cities.
2. `projectRivers(rivers, surfaceRadius)` returns a `RiverLine` for every `River`: the `id`,
   the `name`, the `width` and the `points`, a `Float32Array` with x, y, z in scene units.

About the data:

- A river consists of several parts with the same `name`; the Danube has 14. Only the `id` is
  unique, and 20 parts have no name (`null`).
- `width` is a relative width for a map, between 0.15 and 2, not a length in metres.
- The coordinates are `[longitude, latitude]` in degrees, in this order.

About the lines:

- Every point is exactly on the drawn surface, `surfaceRadius(direction)`.
- Every point of the source is kept. Between them there are more points along the great circle, at
  most a quarter of a terrain cell (0.18 degrees) apart. The longest step of the source is longer
  than a cell and would cut through a mountain.
- Between two points the line is straight. With the real terrain its middle is less than 0.02
  units from the ground; a test checks this limit.

## From the lines to the picture

`createRiverMesh(lines)` returns one mesh for all rivers, so they cost one draw call. Every point of
a line gives two vertices at the same place, in the middle of the river on the ground. The vertex
shader moves them to the two sides, so the geometry never changes when the camera moves.

| Attribute  | Meaning                                                 |
| ---------- | ------------------------------------------------------- |
| `position` | The point of the line on the ground                     |
| `offset`   | The level direction of this side, for half a width of 1 |
| `width`    | The width in the data                                   |

- **Bends:** at a bend the side is longer, so the strip keeps its width. It is at most twice as long,
  otherwise a sharp bend would have a spike.
- **Ends:** the strip reaches half a width beyond its ends, so two parts of a river meet without a gap.

### The width

The width is the larger one of these two:

- `width` × `RIVER_WIDTH` (0.03 units) in the scene. It decides near the ground, and grows when the
  camera comes closer.
- `width` + `MIN_PIXELS` (1) CSS pixels. It decides far away, where the first one would be too thin
  to see. A large river is therefore wider than a small one from everywhere.

With the camera of the game and a window 720 pixels high, the first one decides in the middle of the
picture: the Danube at Budapest (0.35) is about 2 pixels wide and its delta (1.5) about 9. Near the
horizon the second one decides for the small rivers.

### No flicker

The strip lies in the ground, and the graphics card could not decide which of them is in front. The
shader therefore moves only the **depth** `RIVER_DEPTH_LEAD` (0.06 units) towards the camera. The
place in the picture does not change, so a river does not slide out of its valley.

- The lead has to be larger than the distance of a strip from the ground, which is below 0.02 units in
  the middle of the line and more at the sides of a wide river on a slope.
- It is smaller than `SHADOW_ALTITUDE`, and the rivers do not write the depth, so the shadows are
  drawn above them.
- A mountain hides a river behind it only if it is farther in front of the river than the lead. In a
  flat view the lead is up to five times as long.
- The rivers fade out towards the horizon. There they would be thinner than a pixel, and would shimmer.

### Simplification

There is none. The whole file has 37,940 points, and with the points added for the terrain the mesh
has about 76,000 triangles. Leaving out points would first be visible at places such as the
bend north of Budapest, where the Danube turns to the south within one terrain cell. Measure the cost with
[`suite=rivers`](performance.md#comparing-the-rivers) before you change this; the results are in the
[Performance baseline](performance-baseline.md#rivers).

## The layer

`createRiverLayer(load, surfaceRadius)` is off when it is created and requests nothing. `start()`
adds its `group` to the scene, and the [switch](#the-switch) turns it on after the first frame.

- `setEnabled(true)` downloads and projects the rivers and creates the mesh the first time. It
  resolves when they are ready. Later calls send no request.
- `setEnabled(false)` hides the `group` and empties `lines` at once, also during a download. The
  result is kept for the next time.
- If the file is missing or wrong, a warning is logged, `lines` stays empty and the flight goes
  on. `setEnabled()` never rejects; the next `setEnabled(true)` tries again.

## The switch

"Show rivers" is in the [Destination panel](destination.md#the-panel), next to the names of the cities.
It is on at every start and is not saved. `start()` calls `createRiverSwitch()` after the first frame,
so the download (1.1 MB with the package `v1.3.0`) does not delay the start of the flight. Under the
switch a text tells about the download. If it fails, the switch turns off and the text says so;
switching it on again is the retry. The builds without the Earth
package have no panel, so they have no rivers.

## The test sample

`tests/fixtures/danube.geojson` is an unchanged copy of `rivers/danube.geojson` of the package
`v1.3.0`: the parts of the global file that are named Danube. The package is not in Git, so CI needs
it to check the river at Budapest. The game must never request it; a test looks for its name in
`src/` and `scripts/`.

The data is from [Natural Earth](https://www.naturalearthdata.com/) and is in the public domain. A
test compares the SHA-256 of the copy with the manifest of the package, so Prettier and Git leave
the file unchanged. After a new package version, copy the file again and update the hash in
`tests/rivers.test.ts`.
