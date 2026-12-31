# Browser tests

The Playwright tests in `e2e/` run the real game in headless Chromium. They cover what
Vitest cannot: WebGL, image decoding, layout and `src/main.ts`.

## Running

```bash
npx playwright install chromium
npm run test:smoke
npx playwright test e2e/compass.e2e.ts
npm run test:smoke -- --shard=1/4
```

The first command is needed once, and again after a Playwright update. On Linux,
`npx playwright install-deps chromium` installs missing system libraries.

Playwright starts its own Vite server on port 4173 and stops it at the end. The port must
be free, because `playwright.config.ts` does not reuse a running server.

In CI the `browser-smoke` job runs them for pull requests to `develop` and `main`, after
`checks`, split into four shards. See [Continuous Integration](ci.md#browser-test-shards).

`fullyParallel` is on: the tests of one file may run at the same time in different
workers, so a test must not depend on another one, and `beforeAll` runs once in every
worker. If your machine is too loaded and tests time out, run `npm run test:smoke -- --workers=2`.

A build started by a test needs `--bypass-lock` and its own output folder, because every
worker builds for itself and Vite otherwise refuses the second build.

## Files

| File                          | Covers                                                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `e2e/smoke.e2e.ts`            | Startup, WebGL, flight keys, no browser errors                                                                                                         |
| `e2e/aircraft.e2e.ts`         | Plane, maneuvers and smoke, and every flight key                                                                                                       |
| `e2e/compass.e2e.ts`          | Compass HUD                                                                                                                                            |
| `e2e/cloud-shape.e2e.ts`      | A drifting cloud fades out and disappears                                                                                                              |
| `e2e/scale.e2e.ts`            | Proportions of the scene                                                                                                                               |
| `e2e/loading.e2e.ts`          | [Quality screen](graphics-quality.md), saved mode, probe and [loading screen](loading-screen.md)                                                       |
| `e2e/adaptive-quality.e2e.ts` | The [automatic mode](graphics-quality.md#the-automatic-mode-during-the-flight): lowering, offer, manual mode                                           |
| `e2e/quality-switch.e2e.ts`   | The change of the detail level [during the flight](graphics-quality.md#changing-during-the-flight)                                                     |
| `e2e/device-detection.e2e.ts` | Joystick or keyboard and the control guide on each device and saved mode, see [Controls](controls.md) and the manual [Device checks](device-checks.md) |
| `e2e/mobile-controls.e2e.ts`  | Virtual joystick and action buttons with several fingers, see [Controls](controls.md)                                                                  |
| `e2e/startGame.ts`            | Shared helper that opens the game and starts the flight                                                                                                |
| `e2e/earth-assets.e2e.ts`     | Decoding of the Earth maps                                                                                                                             |
| `e2e/earth.e2e.ts`            | The globe of the maps and the build without them, see [Earth surface](earth-surface.md)                                                                |
| `e2e/terrain.e2e.ts`          | Shading, shadows on the terrain and its loading, see [Terrain](terrain.md)                                                                             |
| `e2e/city-names.e2e.ts`       | The names of the cities in the picture, see [Destination](destination.md)                                                                              |
| `e2e/guide.e2e.ts`            | The arrow to the destination and the arrival, see [Destination](destination.md)                                                                        |
| `e2e/destination.e2e.ts`      | The choice of the destination city, see [Destination](destination.md)                                                                                  |
| `e2e/city-lights.e2e.ts`      | The lights of the cities at dusk and dawn, over water and on dark slopes, and their switch, see [Day and night](day-night.md#the-city-lights)          |
| `e2e/day-night.e2e.ts`        | The twilight, the light of every layer and the contrast at night, see [Day and night](day-night.md)                                                    |
| `e2e/ocean.e2e.ts`            | The moving water, the glint and the late loading of the waves, see [Ocean](ocean.md)                                                                   |
| `e2e/foam.e2e.ts`             | The foam at the shores, the glint of the lakes and the late noise, see [Ocean](ocean.md)                                                               |
| `e2e/startup-report.e2e.ts`   | The startup report and its switch, see [Startup performance](startup-performance.md)                                                                   |
| `e2e/flight-report.e2e.ts`    | The report during the flight and the benchmark page, see [Performance](performance.md)                                                                 |
| `e2e/benchmark/`              | The page of `npm run benchmark`, not a test                                                                                                            |
| `e2e/startup.perf.ts`         | Only with `npm run test:perf`: the startup of every level and a flight                                                                                 |
| `e2e/startupReport.ts`        | Shared helpers: the end of the probe and the report of the page                                                                                        |
| `e2e/debugServer.ts`          | Shared helper: a separate Vite server with a value of `VITE_EARTH_DEBUG`                                                                               |
| `e2e/measuredPackage.ts`      | Shared helper: the real or the sample package for the measurement                                                                                      |
| `e2e/magenta.ts`              | Shared helpers: a magenta picture and its share on the screen                                                                                          |
| `e2e/water.ts`                | Shared helpers: pictures of the water on an empty page and the state of the flight                                                                     |
| `e2e/fixtures/earth-masks/`   | Two real maps, see [Earth surface](earth-surface.md#the-test-masks)                                                                                    |
| `e2e/fixtures/earth/`         | Small sample package, see [Earth assets](earth-assets.md)                                                                                              |

## Smoke mode

The server runs with `VITE_EARTH_DEBUG=false` and `VITE_EARTH_BENCHMARK=false`, whatever your `.env` files contain, and with
`--mode smoke`, which changes two things:

- `/earth/` serves the sample package instead of the developer's own copy.
- `window.__flightSmoke()` returns the current state of the game: the detail level of the start
  (`resolution`), what the globe is drawn from now (`globe`: the level or `earth.png`), whether the automatic mode is on (`automatic`), the detected control scheme (`controlScheme`), the pressed controls,
  bank, number of rendered frames, simulated seconds (`gameTime`), speed, flip, maneuver, smoke, the [destination](destination.md) (`destination`: its id, place and place on the screen, or `null`), the arrow to it (`guide`: angle and kilometres, or `null`), the visible names of cities (`names`), the number of the visible parts of [rivers](rivers.md) (`rivers`), whether the [city lights](day-night.md#the-city-lights) are visible (`cityLights`), the lights of the scene (`lights`), the light of the [Sun](day-night.md) at the plane (`light`, `sunHeight`, `sky`), the time of the day (`dayMode`, `daySpeed`, `dayPhase`, `sun`), and the altitudes of the
  plane and the camera, the height of the ground under the plane (`surfaceHeight`) and of its shadow (`shadowAltitude`), the distance of the plane from the middle of the picture (`planeOffset`), the angle (`cameraTilt`) and the field of view of the camera (`cameraFov`). It is a snapshot; changing it does not affect the game.

## Slow rendering

Chromium uses SwiftShader, a software WebGL renderer, so the tests give the same result
without a graphics card. It draws only a few frames per second in CI. One frame moves the
game by at most 0.05 seconds, so the plane also flies slower than in real time. For this
reason a test may run for 180 seconds, and an expectation waits up to 60 seconds.
Parallel tests slow each other down, so use a small window if the size does not matter.

## Controlling the time

The result of the graphics probe would depend on the speed of the test machine. The tests
in `e2e/loading.e2e.ts` therefore stop the clock with `page.clock` and replace
`requestAnimationFrame()`, so they decide how long a frame takes. `page.clock.runFor()`
moves the time, and `page.clock.resume()` lets the game run normally.

The `KAN-35` tests keep the real clock but hold the frames in a queue. `drawFrame(page)`
draws the next one, so a test can stop between the last file and the first frame, and see
whether more than one loop asks for frames.

## Multi-touch

`page.touchscreen` can only tap. `e2e/mobile-controls.e2e.ts` therefore sends
`Input.dispatchTouchEvent` through a CDP session, which creates real pointer events with
pointer capture. To lift one of several fingers, send `touchEnd` naming that finger;
leaving it out of a `touchMove` sends no `pointerup`. `touchCancel` cancels all fingers.

## Writing a test

- Name the file `e2e/<topic>.e2e.ts`; other names are not picked up.
- Wait for a state with `expect.poll()` and `__flightSmoke()`. Do not use fixed delays or
  count on a number of frames per second.
- Open the game with `startGame(page)`. The flight starts only after the quality screen;
  the helper picks 1K, so it does not wait for the probe. It needs an empty storage,
  because a saved mode skips the screen. Every Playwright test starts with one.
- Wait until `frames` is above 1 before you use the game.
- If a test needs a new value, add it to `__flightSmoke()` in `src/main.ts`, inside the
  smoke condition, so that it stays out of the production build.
- To test one module without the game, import it on an empty page, as
  `e2e/earth-assets.e2e.ts` does.
- The server always has the sample package. To test the build without the package, build
  the game into a temporary folder and answer the requests from it with `page.route()`, as
  `e2e/earth.e2e.ts` does.
- Pure logic belongs in Vitest, which is much faster.
