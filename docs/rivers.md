# Rivers

The rivers of the world become lines that lie on the [terrain](terrain.md). All of them, the
Danube too, come from one file of the [Earth package](earth-assets.md),
`rivers/global.geojson`. The lines are calculated but **not drawn yet**: the drawing, the
width that depends on the view and the switch of the player belong to KAN-50.

## Files

| File                            | Role                                                        |
| ------------------------------- | ----------------------------------------------------------- |
| `src/earth/rivers.ts`           | `parseRivers()`, `projectRivers()`, `createRiverLayer()`    |
| `src/earth/assets.ts`           | `loadRivers()`: the download                                |
| `src/main.ts`                   | Publishes the layer as `window.__rivers` on the dev server  |
| `tests/rivers.test.ts`          | Data, lines, Budapest, and the state of the layer           |
| `tests/fixtures/danube.geojson` | Test sample, see [below](#the-test-sample)                  |
| `e2e/rivers.e2e.ts`             | Requests of the game, and the flight without the river data |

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

- Every point is exactly on the drawn surface, `surfaceRadius(direction)`. A renderer has to lift
  the lines a little, or they flicker with the ground.
- Every point of the source is kept. Between them there are more points along the great circle, at
  most a quarter of a terrain cell (0.18 degrees) apart. The longest step of the source is longer
  than a cell and would cut through a mountain.
- Between two points the line is straight. With the real terrain its middle is less than 0.02
  units from the ground; a test checks this limit.

## The layer

`createRiverLayer(load, surfaceRadius)` is off at the start and requests nothing.

- `setEnabled(true)` downloads and projects the rivers the first time. It resolves when the lines
  are ready. Later calls send no request.
- `setEnabled(false)` empties `lines` at once, also during a download. The result is kept for the
  next time.
- If the file is missing or wrong, a warning is logged, `lines` stays empty and the flight goes
  on. `setEnabled()` never rejects; the next `setEnabled(true)` tries again.

`start()` creates the layer only on the dev server, so the builds do not contain it. To try it, run
`npm run dev`, start the flight, open the network tab and type this in the console:

```js
await __rivers.setEnabled(true);
__rivers.lines.filter(({ name }) => name === "Danube");
```

Only `rivers/global.geojson` may appear among the requests.

## The test sample

`tests/fixtures/danube.geojson` is an unchanged copy of `rivers/danube.geojson` of the package
`v1.3.0`: the parts of the global file that are named Danube. The package is not in Git, so CI needs
it to check the river at Budapest. The game must never request it; a test looks for its name in
`src/` and `scripts/`.

The data is from [Natural Earth](https://www.naturalearthdata.com/) and is in the public domain. A
test compares the SHA-256 of the copy with the manifest of the package, so Prettier and Git leave
the file unchanged. After a new package version, copy the file again and update the hash in
`tests/rivers.test.ts`.
