# Day and night

One Sun lights the whole scene. Flying around the Earth, the pilot passes from the day through a
gradual twilight into the night. The Earth never turns: only the direction of the Sun may
change, so every city, shore and mountain keeps its place.

## Files

| File                                  | Role                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/earth/dayNight.ts`               | `createDayNight()`: the Sun, the lamps, the sky, the twilight, and where shadows fall |
| `src/earth/shaders/earth.frag.glsl`   | The light on the globe, the slopes and the direction of the glint                     |
| `src/earth/shaders/picture.frag.glsl` | The light on the globe of `earth.png`, `createPictureMaterial()`                      |
| `src/main.ts`                         | `start()` creates the Sun; `drawFrame()` updates it                                   |
| `tests/day-night.test.ts`             | The rules: a simulated flight over the border, the lamps and the shadows              |
| `e2e/day-night.e2e.ts`                | The picture: every layer, the contrast at night, and the game                         |

## The model

The Sun is a unit vector from the centre of the Earth. At a place, the dot product of this vector
and straight up is the **height** of the Sun: 1 overhead, 0 at the horizon, −1 at midnight. It is
the only input of the light:

```text
share = smoothstep(TWILIGHT.start, TWILIGHT.end, height)    separately for red, green and blue
light = mix(NIGHT_LIGHT, 1, share)
```

- **By day** the light is exactly 1, so flat ground has the colours of the maps.
- **At the sunset** red stays longer than blue, so the light is warm. Every channel only falls or only
  rises, without a step.
- **At night** a weak blue light is left, so the shores can be seen.

`SUN_SHADER` is the same calculation for the shaders. Its numbers are written from the constants of
TypeScript, so the two cannot differ.

## The Sun of the scene

`createDayNight(scene)` adds the two lamps and the background to the scene. It returns:

| Member                                 | Meaning                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| `direction`                            | The vector of the Sun, the value of the uniform `sunDirection`                 |
| `setSun(lat, lon)`                     | Moves the Sun above a place, in degrees; throws if it is not finite            |
| `update(position)`                     | Sets the lamps, the sky and the two colours for the place of the plane         |
| `light`                                | The light at the plane                                                         |
| `nearLight`                            | The same for the plane, the trails and the smoke; at least `NEAR_NIGHT`        |
| `castShadow(position, height, target)` | Writes the way from an object to its shadow, and returns the strength (0 to 1) |

The vector and the colours are changed in place and shared with the materials. Never copy or
replace them. The game puts the Sun above `START_SUN` and does not move it yet. The flight starts by
day, and to the north the twilight begins after about 35 seconds.

## What follows the Sun

| Layer                                   | Light                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------- |
| Globe, foam, lakes, rivers              | `light` of every pixel or point                                                     |
| Slopes, waves                           | The side towards the Sun is lighter                                                 |
| Glint of the water                      | Where the water mirrors the Sun; none below the horizon                             |
| Clouds                                  | `light` of their own place. Their colours are sRGB, so it is converted              |
| Sky                                     | One colour, from the place of the plane                                             |
| Plane                                   | The two lamps; `setLight()` darkens its reflections                                 |
| Trails, smoke                           | `nearLight`                                                                         |
| [Shadows](shadows.md)                   | Away from the Sun, at most as long as at 60° from overhead; they fade before sunset |
| Pin of the destination, names of cities | Always bright, because they are marks and not parts of the landscape                |

## Tuning

| Constant                             | Effect                                                                           |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `TWILIGHT`                           | Width and colour of the twilight. A narrow band changes faster during the flight |
| `NIGHT_LIGHT`                        | Brightness of the night                                                          |
| `NEAR_NIGHT`                         | Brightness of the plane and its trails at night                                  |
| `START_SUN`                          | Where the Sun is overhead. The start of the flight must stay by day              |
| `AMBIENT_INTENSITY`, `SUN_INTENSITY` | The two lamps, so only the plane                                                 |
| `SHADOW_FADE`, `LONGEST_SHADOW`      | End and length of the shadows                                                    |

The contrast of the plane and of the trails must stay above 3:1 over snow at night. A brighter
`NIGHT_LIGHT` therefore needs a higher `NEAR_NIGHT`; `e2e/day-night.e2e.ts` checks it.

## Adding a new layer

- **Own shader:** put `SUN_SHADER` before its text, add the uniform `sunDirection` with
  `dayNight.direction` itself, and multiply the linear colour by `sunlight(up)`.
- **Material of Three.js that reacts to lamps:** nothing to do, but the lamps show the light at the
  plane. It is wrong for something far away.
- **Near the plane without lamps:** use `nearLight` as the colour.

Without the parameter `sunDirection` the vector is zero, which means a constant day: full light
everywhere, and the direction of `SHADOW_CONFIG`. Many tests draw the globe like this.

## Before you change it

- **Copied uniforms:** `material.clone()` copies the vector too, so the copy does not follow the Sun.
  The shadows of the clouds are such copies; they get their light from `castShadow()`.
- **Tests:** in smoke mode `window.__setSun(lat, lon)` moves the Sun, and `__flightSmoke()` returns `light`,
  `sunHeight` and `sky` at the plane.
- **Not included:** the player cannot control the time of the day, and the cities have no lights.
