# Ocean

The ocean has moving waves and a glint of the light. Their two textures arrive during the
flight. Until then, and if they fail, the water is static: it has the plain colour of
the map, as described in [Earth surface](earth-surface.md#mixing).

## Files

| File                           | Role                                                           |
| ------------------------------ | -------------------------------------------------------------- |
| `src/earth/ocean.ts`           | `createOcean()`: starts and moves the waves; `WAVES`           |
| `src/earth/shaders/ocean.glsl` | `addWaves()`: draws the waves and the glint                    |
| `src/earth/material.ts`        | The uniforms and the constants of the look                     |
| `src/main.ts`                  | `loadWaves()` downloads the textures; `drawFrame()` moves them |
| `tests/ocean.test.ts`          | Speeds, offsets and the gradual start                          |
| `e2e/ocean.e2e.ts`             | The picture, the time of the requests and missing textures     |

`ocean.glsl` is not a whole shader. `material.ts` puts its text before `earth.frag.glsl`,
which calls `addWaves()` with the colour of the ocean before it mixes in the land and the
lakes. The land and the lakes therefore neither move nor glint.

## The controller

`createOcean(material)` gets the material of `createEarthMaterial()` and returns the
controller. The water is static until `setWaves()` is called.

- `setWaves({ waveA, waveB })`: starts the waves. It sets the wrapping of the textures, which
  must stay in the memory while the globe is drawn.
- `update(delta)`: moves the waves by the given seconds. It does nothing while the water is
  static.
- `time`: seconds since the water moves, 0 while it is static. In smoke mode
  `__flightSmoke()` returns it as `waterTime`.

The effect grows from nothing to its full strength in `FADE_IN` seconds.

## How it is drawn

1. **Two layers:** `wave-a.png` and `wave-b.png` are normal maps. Each has its own tile size and
   velocity in `WAVES`, and the shader adds their slopes.
2. **Projection:** the textures are projected along the x, y and z axes and blended by the
   direction of the surface. The coordinates of the maps would squeeze the waves at the poles.
3. **Ripples:** the side of a wave that faces the light is lighter and the other side darker.
4. **Glint:** the brightest place is where the water mirrors the light into the camera, so it
   moves with the view. The light comes from the side opposite to the shadows, with the
   angles of `SHADOW_CONFIG`.

## Tuning

| Constant          | Place         | Effect                                     |
| ----------------- | ------------- | ------------------------------------------ |
| `WAVES`           | `ocean.ts`    | Tile size and velocity of the layers       |
| `WAVE_STEEPNESS`  | `material.ts` | Slope of the waves; also spreads the glint |
| `RIPPLE_STRENGTH` | `material.ts` | Contrast of the waves outside the glint    |
| `GLINT_STRENGTH`  | `material.ts` | Brightness of the glint                    |
| `GLINT_SHARPNESS` | `material.ts` | A larger number gives a smaller spot       |

The sample package has flat, one-colour wave textures, so tune with the
[real package](earth-assets.md).

## Loading

After the first frame is drawn and the controls are connected, `start()` calls
`markFirstFrame()` and then `loadWater()` of the
[loader](earth-assets.md#water-layers). The flight does not wait for it.

The two textures are used only together. If one of them fails or stops arriving, a warning
is written to the console, the water stays static until the next start, and the player gets
no message. The builds that draw `earth.png` have no waves and request nothing.

## Before you change it

- **Precision:** the offsets drop whole tiles, because the GPU would lose the small steps of a
  large number in a long flight.
- **Cost:** moving water reads six more texture samples per pixel. Static water reads none.
- **No recompiling:** the uniforms hold a flat 1 × 1 texture from the start. Do not add the
  waves with a `#define`, because compiling during the flight would stop the picture.
- **`noise.png`** is in the package but is not downloaded, because nothing uses it yet.
