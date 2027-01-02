# Earth surface

The globe shows the daytime land, the ocean and the lakes in their real places. It is drawn
from the four maps of the chosen [detail level](graphics-quality.md), which the
[browser loader](earth-assets.md#the-browser-loader) downloads. The mountains
are described in [Terrain](terrain.md), and the moving water in [Ocean](ocean.md). The
light of the Sun is described in [Day and night](day-night.md).

## Files

| File                                | Role                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/earth/createEarth.ts`          | `createEarth()`: the sphere, still without mountains                                       |
| `src/earth/material.ts`             | `createEarthMaterial()`, `prepareMaps()`, `setMaps()`, `LAKE_COLOR`: textures and uniforms |
| `src/earth/shaders/earth.vert.glsl` | Passes on the texture coordinates and the slope                                            |
| `src/earth/shaders/earth.frag.glsl` | Mixes the maps and shades the slopes                                                       |
| `src/main.ts`                       | `start()` creates the globe; `createPictureEarth()` see below                              |
| `e2e/earth.e2e.ts`                  | Colours, real places, the date line and the build without maps                             |
| `e2e/fixtures/earth-masks/`         | Two real maps for the tests                                                                |

`createEarth(maps, anisotropy)` gets the textures `land`, `ocean`, `surface` and `lakes`,
and returns a smooth mesh with the radius `RADIUS`. It changes the wrapping and the anisotropy of
the textures, so call it before they are drawn. The maps must not be disposed while the
globe is visible. `setMaps()` replaces them together with those of another level, after
`prepareMaps()`, see [Graphics quality](graphics-quality.md#changing-during-the-flight).

The shaders are imported as text with Vite's `?raw`.

## Mixing

```text
base  = mix(ocean, land, surface.r)
color = mix(base, LAKE_COLOR, lakes.r)
```

The slopes of the land are then made lighter or darker, see
[Terrain](terrain.md#shading), and everything is multiplied by the [light](day-night.md#the-model). Flat ground
keeps this colour by day. The ocean gets its waves and foam,
and the lakes their glint, before the mixing, see [Ocean](ocean.md). The [city lights](day-night.md#the-city-lights)
are added last.

- **`surface.png`:** red is 0 for ocean and 1 for land. Green is the distance from the shore,
  used by the [foam](ocean.md#foam). Blue is the depth and is not used.
- **`lakes.png`:** the cover is continuous. Do not add a threshold: the Balaton is only a
  few pixels wide, and its 4K sample at 46.84° N, 17.72° E has a cover of 116/255.
- **`LAKE_COLOR`:** `surface.png` marks the lakes as land, so they need a colour of their
  own. `land.webp` is almost black there, and `ocean.webp` bright turquoise. Change the
  colour of all lakes in `src/earth/material.ts`.
- **1K:** the Balaton is only two pale pixels there, so it cannot be recognised.

## Colour spaces

The two colour maps are sRGB textures, so the GPU gives the shader linear values. The two
masks are data (`NoColorSpace`) and are read unchanged. The mixing is therefore done in
linear light, and `#include <colorspace_fragment>` converts the result for the screen.
Without this line the globe would be too dark.

## Two halves at 16K

A texture 16384 pixels wide is too large for many devices, and WebP cannot store it. The land, the
surface and the lakes of 16K therefore come as a western and an eastern half, split at longitude 0.
`sampleMap()` of the shader reads both for every pixel and picks one with `step()`, so that the
choice of the mip level does not break at the join. The halves are clamped at their edges, while
the shared 8K ocean repeats.

## The date line

The left and the right edge of the maps meet at 180°. `RepeatWrapping` in the horizontal
direction lets the texture filter read across the edge; with the default setting a step is
visible there. The vertical direction stays clamped, because the poles do not meet.

## Builds without the Earth package

Only the dev server and the release build with the switch have the maps, see
[Loading screen](loading-screen.md#the-earth-package). Every other build downloads only
`earth.png`, and `createPictureEarth()` draws it with a brighter ocean. There is no fallback
from the maps to `earth.png`: a failed map shows the retry button.

## The test masks

The real package is not in Git, and the sample package has only tiny one-colour pictures.
`e2e/fixtures/earth-masks/` therefore contains unchanged copies of `4k/lakes.png` and
`1k/surface.png`, with their licence. They are not in the build.

Three `KAN-37 AC3` tests draw the whole real package from `local-assets/earth-v1.3.0`. They
are skipped if it is missing, so also in CI. Run them after a change of the shader:

```bash
npx playwright test e2e/earth.e2e.ts
```

After a [change of the package version](earth-assets.md#changing-the-version):

1. Copy the two files again.
2. Update the version and the SHA-256 values in their `README.md` and in the `KAN-37 AC7`
   test in `tests/earth-assets.test.ts`.
3. Update the folder and the expected values in `e2e/earth.e2e.ts`.
