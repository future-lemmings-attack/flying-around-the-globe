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
| `src/dayNightPanel.ts`                | `createDayNightPanel()`: the "Time of day" button and panel                           |
| `src/earth/cityLights.ts`             | `createCityLights()`: the layer of the city lights                                    |
| `src/earth/shaders/night.glsl`        | `addCityLights()`: the picture of the city lights                                     |
| `src/cityLightSwitch.ts`              | `createCityLightSwitch()`: the "City lights at night" switch                          |
| `src/frameClock.ts`                   | `createFrameClock()`: the game time between two frames                                |
| `src/main.ts`                         | `start()` creates the Sun; `drawFrame()` updates it                                   |
| `tests/day-night.test.ts`             | The rules: a simulated flight over the border, the lamps and the shadows              |
| `tests/solar-time.test.ts`            | The time of the day, driven by a test clock                                           |
| `tests/city-lights.test.ts`           | The download and the state of the city lights                                         |
| `e2e/city-lights.e2e.ts`              | The city lights in the picture and in the game                                        |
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
replace them. The Sun starts above `START_SUN`, and the time of the day moves it at once to at most 25° from the
plane. Only the time of the day turns it in the game.

## The time of the day

The player chooses in the "Time of day" panel between **Constant day** (the start) and
**Day-night cycle** with a speed from 1 to 10. Nothing is saved, and there is no pause.

`createSolarTime(direction)` in `src/earth/dayNight.ts` turns the shared vector in place:

| Member                     | Meaning                                                                  |
| -------------------------- | ------------------------------------------------------------------------ |
| `mode`, `speed`, `phase`   | `"day"` or `"cycle"`; 1 to 10; the part of the day, 0 <= phase < 1       |
| `start(position)`          | Puts the Sun to its place at once, only at the start of the flight       |
| `setMode(mode)`            | Chooses the mode; the cycle starts from the longitude of the present Sun |
| `setSpeed(speed)`          | Throws if the speed is not between 1 and 10; the phase does not change   |
| `advance(delta, position)` | Passes `delta` seconds; call it before `dayNight.update()`               |
| `hold()`                   | Stops the Sun until the next `setMode()`, for `window.__setSun()`        |

- **Constant day:** the Sun stays while it is at most 25° from the plane, then follows it. The
  ground in the picture is at most 42° from the plane, and the light is full up to 69.5° from the
  Sun, so everything visible is in daylight.
- **Cycle:** the Sun goes to the west above 15° S. A day is 10 minutes divided by the speed. After
  a whole day the rest of the phase is kept. The speed of 5 gives a day of 2 minutes.
- **No jumps:** the Sun turns at most 60° per second along the shortest arc, so a change of the mode
  takes at most 3 seconds. On the exact opposite side a fixed axis across the Sun is used.
- **Background:** `createFrameClock()` in `src/frameClock.ts` gives at most 0.05 s for a frame.
  `start()` resets it on every `visibilitychange`, so the first frame after the return passes no
  time. Below 20 frames per second the game, and the cycle too, is slower than the real time.

`createDayNightPanel(solarTime, onOpen)` in `src/dayNightPanel.ts` connects the panel. `onOpen`
closes the other panels; the returned function closes this one, and `start()` calls it when another
panel opens. The layout in `src/style.css` moves the button for narrow and very low windows.

## The city lights

"City lights at night" in the "Time of day" panel shows where people live. It is off at every start and is
not saved, because its map, `night/lights.jpg`, is 0.6 MB that a flight by day does not need. In the
constant day the switch works too, but nothing shines, because everything visible is in daylight.

`night.glsl` adds the lights to the finished colour of the ground:

```text
night = 1 - smoothstep(CITY_LIGHT_TWILIGHT.full, CITY_LIGHT_TWILIGHT.none, height)
light = CITY_LIGHT_COLOR * night * dryLand * map * map
```

- **`height`** is the height of the Sun at the place, without the slope of the ground. The dark side of
  a mountain by day therefore has no lights. They start around the sunset and end around the sunrise.
- **`dryLand`** is the cover of the land without the lakes, from the [masks](earth-surface.md#mixing). The
  map itself has lights on about 1% of the ocean, for example ships and oil rigs.
- **`map`** is squared, so the centre of a city stands out from the glow around it.

The map follows the [detail level](graphics-quality.md), chosen by `nightFile()` of
`src/earth/nightLevel.ts`:

| Level      | Night map                    |
| ---------- | ---------------------------- |
| 1K and 2K  | `night/lights.jpg` (4K)      |
| 4K         | `night/lights-8k.jpg`        |
| 8K and 16K | `night/lights-16k.jpg` (16K) |

If the package lacks a map, or it is wider than the device allows, the next smaller one is used.

`createCityLights(material, anisotropy, load, choose, level)` is off when it is created and requests nothing.

- `setEnabled(true)` downloads the map the first time and writes the uniforms. It resolves to whether the
  map is ready, and never rejects. Later calls send no request.
- `setEnabled(false)` hides the lights at once, also during a download. The map is kept.
- `setLevel(level)` takes the map of another level in the background. The old map stays until the new
  one has arrived, also after a failure. While the lights are off, it only frees a map of another size.
- `visible` tells whether the lights are on and a map has arrived.
- After a failure the flight goes on, the switch turns off and the text under it says so. Switching it
  on again is the retry.

The map does not depend on the list of the cities: each can fail alone. 8K and 16K share one map,
which a change between them keeps. The builds without the Earth
package have no map, so they hide the switch.

While the lights are off, the shader does not read the map. [`suite=lights`](performance.md#comparing-the-city-lights)
measures the cost, see the [Performance baseline](performance-baseline.md#city-lights).

## What follows the Sun

| Layer                                   | Light                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------- |
| Globe, foam, lakes, rivers              | `light` of every pixel or point                                                     |
| City lights                             | Only at night, by the height of the Sun                                             |
| Slopes, waves                           | The side towards the Sun is lighter                                                 |
| Glint of the water                      | Where the water mirrors the Sun; none below the horizon                             |
| Clouds                                  | `light` of their own place. Their colours are sRGB, so it is converted              |
| Sky                                     | One colour, from the place of the plane                                             |
| Plane                                   | The two lamps; `setLight()` darkens its reflections                                 |
| Trails, smoke                           | `nearLight`                                                                         |
| [Shadows](shadows.md)                   | Away from the Sun, at most as long as at 60° from overhead; they fade before sunset |
| Pin of the destination, names of cities | Always bright, because they are marks and not parts of the landscape                |

## Tuning

| Constant                                  | Effect                                                                                   |
| ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| `TWILIGHT`                                | Width and colour of the twilight. A narrow band changes faster during the flight         |
| `NIGHT_LIGHT`                             | Brightness of the night                                                                  |
| `NEAR_NIGHT`                              | Brightness of the plane and its trails at night                                          |
| `START_SUN`                               | Where the Sun is overhead. The start of the flight must stay by day                      |
| `AMBIENT_INTENSITY`, `SUN_INTENSITY`      | The two lamps, so only the plane                                                         |
| `SHADOW_FADE`, `LONGEST_SHADOW`           | End and length of the shadows                                                            |
| `CITY_LIGHT_TWILIGHT`, `CITY_LIGHT_COLOR` | When the city lights appear, and their colour and brightness; in `src/earth/material.ts` |
| `DAY_LIMIT`, `SUN_RATE`                   | How far the Sun of the constant day may be, and how fast it turns                        |
| `DAY_SECONDS`, `DAY_SPEED`                | Length of a day at speed 1, and the range of the slider                                  |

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
- **Tests:** in smoke mode `window.__setSun(lat, lon)` moves the Sun and holds it until the next
  choice of a mode. `__flightSmoke()` returns `light`, `sunHeight` and `sky` at the plane, and
  `dayMode`, `daySpeed`, `dayPhase`, `sun` (the direction) and `cityLights` (whether they are visible). `tests/solar-time.test.ts` checks the
  time with a test clock, `e2e/day-night.e2e.ts` the panel, the background and the layout. A real
  switch of the browser tab has to be tried by hand.
- **Not included:** there is no pause. The city lights do not light the clouds or the plane.
