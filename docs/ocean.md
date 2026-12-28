# Ocean

The ocean has moving waves, a glint of the light and foam at its shores. The lakes only have
a softer glint. The three textures of the water arrive during the flight. Until then the
water is static: it has the plain colour of the map, as described in
[Earth surface](earth-surface.md#mixing).

## Files

| File                           | Role                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `src/earth/ocean.ts`           | `createOcean()`: starts and moves the waves; `WAVES`                           |
| `src/earth/shaders/ocean.glsl` | `addWaves()`: draws the waves and the glint                                    |
| `src/earth/shaders/foam.glsl`  | `addFoam()`: draws the foam                                                    |
| `src/earth/material.ts`        | The uniforms and the constants of the look                                     |
| `src/main.ts`                  | `loadWaves()` and `loadFoam()` download the textures; `drawFrame()` moves them |
| `tests/ocean.test.ts`          | Speeds, offsets and the gradual start                                          |
| `e2e/ocean.e2e.ts`             | The picture, the time of the requests and missing textures                     |
| `e2e/foam.e2e.ts`              | The foam, the lakes and the late noise                                         |
| `e2e/water.ts`                 | Draws the globe for both browser tests                                         |

`ocean.glsl` and `foam.glsl` are not whole shaders. `material.ts` puts their text before
`earth.frag.glsl`, which changes the colours of the ocean and of the lakes before it mixes
them with the land. The land therefore neither moves nor glints, and only the ocean gets foam.

## The controller

`createOcean(material)` gets the material of `createEarthMaterial()` and returns the
controller. The water is static until `setWaves()` is called.

- `setWaves({ waveA, waveB })`: starts the waves. It sets the wrapping of the textures, which
  must stay in the memory while the globe is drawn.
- `setNoise(noise)`: starts the foam, with the same conditions. The foam and the waves do not
  need each other.
- `update(delta)`: moves the waves and the foam by the given seconds, whichever has started.
- `time`: seconds since the water moves, 0 while it is static. In smoke mode
  `__flightSmoke()` returns it as `waterTime`.
- `foamTime`: the same for the foam, also in `__flightSmoke()`.

The foam starts when `setNoise()` is called. Both effects grow from nothing to their full
strength in `FADE_IN` seconds.

## How it is drawn

1. **Two layers:** `wave-a.png` and `wave-b.png` are normal maps. Each has its own tile size and
   velocity in `WAVES`, and the shader adds their slopes.
2. **Projection:** the textures are projected along the x, y and z axes and blended by the
   direction of the surface. The coordinates of the maps would squeeze the waves at the poles.
3. **Ripples:** the side of a wave that faces the light is lighter and the other side darker.
4. **Glint:** the brightest place is where the water mirrors the light into the camera, so it
   moves with the view. The light comes from the side opposite to the shadows, with the
   angles of `SHADOW_CONFIG`.
5. **Lakes:** they get only the glint, weaker and with its own size. Their waves are the same as
   on the ocean.

### Foam

The green channel of `surface.png` is the distance from the shore: 0 at the shore and on the
land, and 255 from about 0.7° away. `addFoam()` adds the noise to it, so the band breaks up into
patches, and multiplies the result by the closeness of the shore, so open water has none. The
noise moves slowly.

The green channel is also 0 on the lakes. They have no foam only because the red channel marks
them as land, so the foam must stay in the colour of the ocean, before the mixing.

## Tuning

| Constant                                        | Place         | Effect                                     |
| ----------------------------------------------- | ------------- | ------------------------------------------ |
| `WAVES`                                         | `ocean.ts`    | Tile size and velocity of the layers       |
| `WAVE_STEEPNESS`                                | `material.ts` | Slope of the waves; also spreads the glint |
| `RIPPLE_STRENGTH`                               | `material.ts` | Contrast of the waves outside the glint    |
| `GLINT_STRENGTH`                                | `material.ts` | Brightness of the glint                    |
| `GLINT_SHARPNESS`                               | `material.ts` | A larger number gives a smaller spot       |
| `LAKE_GLINT_STRENGTH`, `LAKE_GLINT_SHARPNESS`   | `material.ts` | The same two for the lakes                 |
| `FOAM_STRENGTH`                                 | `material.ts` | Opacity of the densest foam                |
| `FOAM_SIZE`, `FOAM_VELOCITY`                    | `ocean.ts`    | Size and movement of the patches           |
| `FOAM_ROUGHNESS`, `FOAM_START`, `FOAM_SOFTNESS` | `foam.glsl`   | How broken, wide and soft the band is      |

The sample package has flat, one-colour wave textures, so tune with the
[real package](earth-assets.md).

## Loading

After the first frame is drawn and the controls are connected, `start()` calls
`markFirstFrame()` and then `loadWater()` of the
[loader](earth-assets.md#water-layers). The flight does not wait for it.

`loadNoise()` starts at the same time, as a separate operation. If the noise fails, only the
foam is missing, and a warning is written to the console.

The two textures of the waves are used only together. If one of them fails or stops arriving,
a warning is written to the console, and the water stays static until the next start. The
player gets no message in either case. The builds that draw `earth.png` have neither waves nor foam and request nothing.

## Before you change it

- **Precision:** the offsets drop whole tiles, because the GPU would lose the small steps of a
  large number in a long flight.
- **Cost:** the waves read six more texture samples per pixel and the foam three. Before they
  start, they read none.
- **No recompiling:** the uniforms hold a flat 1 × 1 texture from the start. Do not add the
  waves with a `#define`, because compiling during the flight would stop the picture.
- **Test noise:** `noise.png` of the sample package has one colour, so `e2e/water.ts` draws its
  own pattern. It has stripes, and a narrow shore can be in the gap between two of them.
