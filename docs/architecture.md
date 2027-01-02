# Architecture

The game is a single page without a framework. `index.html` contains the HUD elements,
and `src/main.ts` creates the Three.js scene and runs the animation loop.

## Modules

| File                                 | Role                                                     | Details                                                                      |
| ------------------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `src/main.ts`                        | Startup, globe, camera and the frame loop                | this document                                                                |
| `src/flight.ts`                      | Flight state, movement on the sphere, geographic helpers | [Aircraft](aircraft.md)                                                      |
| `src/input.ts`                       | Keyboard state and one-shot keys                         | [Aircraft](aircraft.md)                                                      |
| `src/controls/deviceDetection.ts`    | Chooses joystick or keyboard at startup                  | [Controls](controls.md)                                                      |
| `src/controls/virtualJoystick.ts`    | Virtual joystick of phones and tablets                   | [Controls](controls.md)                                                      |
| `src/controls/actionButtons.ts`      | Upside down, aerobatics and smoke buttons                | [Controls](controls.md)                                                      |
| `src/maneuvers.ts`                   | Flip, loop and roll; `stepFlight()`                      | [Aircraft](aircraft.md)                                                      |
| `src/plane.ts`                       | The plane model                                          | [Aircraft](aircraft.md)                                                      |
| `src/livery.ts`                      | Generated textures of the plane                          | [Aircraft](aircraft.md)                                                      |
| `src/trail.ts`                       | Wingtip trails                                           | [Aircraft](aircraft.md)                                                      |
| `src/smoke.ts`                       | Pink smoke                                               | [Aircraft](aircraft.md)                                                      |
| `src/speed.ts`                       | Speed HUD                                                | [Aircraft](aircraft.md)                                                      |
| `src/clouds.ts`                      | Cloud groups                                             | [Clouds](clouds.md)                                                          |
| `src/cloudShadow.ts`                 | Soft shadows of the clouds                               | `docs/shadows.md`                                                            |
| `src/shadows.ts`                     | Shared shadow rules and the shadow of the plane          | `docs/shadows.md`                                                            |
| `src/compass.ts`                     | Compass HUD                                              | [Compass HUD](compass.md)                                                    |
| `src/scale.ts`                       | Sizes and distances                                      | [Scale](scale.md)                                                            |
| `src/camera.ts`                      | Place and field of view of the camera                    | [Scale](scale.md#camera-and-view)                                            |
| `src/qualityScreen.ts`               | Quality screen with the control guide                    | [Graphics quality](graphics-quality.md)                                      |
| `src/qualityStorage.ts`              | Saved graphics mode                                      | [Graphics quality](graphics-quality.md)                                      |
| `src/qualityPanel.ts`                | Panel that changes the detail level during the flight    | [Graphics quality](graphics-quality.md#changing-during-the-flight)           |
| `src/loadingScreen.ts`               | Status of the startup                                    | [Loading screen](loading-screen.md)                                          |
| `src/diagnostics/startupReport.ts`   | Fields and text of the startup report                    | [Startup performance](startup-performance.md)                                |
| `src/diagnostics/startupRecorder.ts` | Startup times, only on the dev server                    | [Startup performance](startup-performance.md)                                |
| `src/diagnostics/flightReport.ts`    | Statistics and text of the flight report                 | [Performance](performance.md)                                                |
| `src/diagnostics/flightRecorder.ts`  | Frame times, only on the dev server                      | [Performance](performance.md)                                                |
| `src/automaticQuality.ts`            | Automatic mode: frame times, messages and the offer      | [Graphics quality](graphics-quality.md#the-automatic-mode-during-the-flight) |
| `src/earth/adaptiveQuality.ts`       | Decisions of the automatic mode                          | [Graphics quality](graphics-quality.md#the-automatic-mode-during-the-flight) |
| `src/earth/quality.ts`               | Recommendation of the detail level                       | [Graphics quality](graphics-quality.md)                                      |
| `src/earth/qualitySwitch.ts`         | Replacement of the maps during the flight                | [Graphics quality](graphics-quality.md#changing-during-the-flight)           |
| `src/earth/availability.ts`          | Files of the levels and of the package                   | [Earth assets](earth-assets.md#optional-levels)                              |
| `src/earth/textureUpload.ts`         | Copy of a map to the graphics card                       | [Graphics quality](graphics-quality.md#8k-and-16k)                           |
| `src/earth/contextRecovery.ts`       | Return from a lost WebGL context                         | [Graphics quality](graphics-quality.md#8k-and-16k)                           |
| `src/earth/nightLevel.ts`            | Night map of a level                                     | [Day and night](day-night.md#the-city-lights)                                |
| `src/earth/graphicsProbe.ts`         | Measurement of the frame times                           | [Graphics quality](graphics-quality.md)                                      |
| `src/earth/assets.ts`                | Loader of the Earth package                              | [Earth assets](earth-assets.md)                                              |
| `src/earth/createEarth.ts`           | The globe made of the maps                               | [Earth surface](earth-surface.md)                                            |
| `src/earth/material.ts`              | Material and shaders of the globe                        | [Earth surface](earth-surface.md)                                            |
| `src/earth/dayNight.ts`              | The Sun, the lamps, the sky and the twilight             | [Day and night](day-night.md)                                                |
| `src/dayNightPanel.ts`               | Button and panel of the time of the day                  | [Day and night](day-night.md#the-time-of-the-day)                            |
| `src/earth/cityLights.ts`            | Lights of the cities at night                            | [Day and night](day-night.md#the-city-lights)                                |
| `src/cityLightSwitch.ts`             | "City lights at night" switch                            | [Day and night](day-night.md#the-city-lights)                                |
| `src/frameClock.ts`                  | Game time between two frames                             | [Day and night](day-night.md#the-time-of-the-day)                            |
| `src/earth/ocean.ts`                 | Moving waves and foam                                    | [Ocean](ocean.md)                                                            |
| `src/earth/terrain.ts`               | Mountains and the height of the ground                   | [Terrain](terrain.md)                                                        |
| `src/earth/rivers.ts`                | Lines of the rivers on the terrain, and their layer      | [Rivers](rivers.md)                                                          |
| `src/earth/riverMesh.ts`             | Strips of the rivers and their material                  | [Rivers](rivers.md)                                                          |
| `src/riverSwitch.ts`                 | "Show rivers" switch                                     | [Rivers](rivers.md#the-switch)                                               |
| `src/earth/cities.ts`                | The list of the cities                                   | [Destination](destination.md)                                                |
| `src/earth/destination.ts`           | The selected city and its pin                            | [Destination](destination.md)                                                |
| `src/earth/cityNames.ts`             | Visible names of cities and their layout                 | [Destination](destination.md)                                                |
| `src/cityNameLayer.ts`               | Names of the cities over the picture                     | [Destination](destination.md)                                                |
| `src/destinationGuide.ts`            | Arrow to the destination and the arrival                 | [Destination](destination.md)                                                |
| `src/destinationPanel.ts`            | Button and panel of the destination                      | [Destination](destination.md)                                                |
| `worker/index.ts`                    | Cloudflare Worker: serves the private Earth package      | [Deployment](ci.md#earth-package-route)                                      |

Only `src/main.ts` connects the parts. The movement, input and speed modules do not
touch the scene, so Vitest can test them without a browser.

## Startup

`start()` runs once, in this order. The [loading screen](loading-screen.md) shows the
current step, except during step 4:

1. It creates the renderer, with the pixel ratio limited to 1.5, and adds its canvas to
   `#app`.
2. It creates the scene, the camera, and the Sun with its lamps, see [Day and night](day-night.md).
3. `detectControlScheme()` chooses the joystick or the keyboard for the whole session, see
   [Controls](controls.md). It selects the control guide of the next step and whether the
   joystick and the action buttons are shown.
4. `selectResolution()` decides the detail level. A saved mode starts without a question.
   Otherwise it measures the device, shows the data sizes and the control guide, and waits
   until the player chooses, see [Graphics quality](graphics-quality.md).
5. It loads the five files of the chosen level, or only `earth.png` if the build does not
   have the Earth package. It waits for all of them, and after a failure for the player's
   retry.
6. It creates the globe, a sphere with the radius `RADIUS`. `createEarth()` draws it from
   the maps, see [Earth surface](earth-surface.md), and `raiseTerrain()` raises the
   mountains, see [Terrain](terrain.md). Without the package
   `createPictureEarth()` uses `earth.png` and brightens its dark ocean pixels.
7. It creates the flight above southern Africa (30° S, 26° E), heading north, and then
   the HUD, the plane, the trails, the smoke, the clouds and the shadows.
8. It compiles the shaders and draws the first frame.
9. It hides the loading screen, shows the HUD, connects the keyboard and, in the
   `joystick` scheme, the joystick and the action buttons, shows the button of the
   [destination](destination.md) if the build has the package, and starts the loop with
   `renderer.setAnimationLoop()`.
10. If the globe is made of the maps, it downloads the waves and the noise of the foam during
    the flight, see [Ocean](ocean.md). If the build has the package, it also downloads the
    [rivers](rivers.md#the-switch) and the [cities](destination.md#the-panel). A failure only leaves out that effect.

## Frame loop

The time step is in seconds and is limited to 0.05, so a slow frame or a return to the
tab does not make the plane jump. Below 20 frames per second the game therefore runs
slower than real time.

1. `stepFlight()` moves the maneuver and the flight.
2. The compass and the speed HUD are updated.
3. The plane is placed on its path, above the [terrain](terrain.md#flying-above-the-terrain),
   and gets its bank and maneuver. The lamps, the sky and the light of the plane follow its place,
   see [Day and night](day-night.md).
4. The shadow of the plane, the trails and the smoke follow the visible plane.
5. `dissipateClouds()` pushes away the touched clouds, then the clouds move, and their
   shadows follow, and the [waves and the foam](ocean.md) move.
6. The camera follows, and the scene is rendered.

The order matters: steps 3 to 6 use the position from step 1, and step 4 needs the world
coordinates from step 3.

## Coordinates and camera

`flight.position` is a unit vector from the centre of the Earth, and `flight.heading` is
a unit vector tangent to the surface. Objects are placed by multiplying the position by
`RADIUS` plus an altitude from `src/scale.ts`; the plane and the shadows use the height of the
[terrain](terrain.md) instead of `RADIUS`. +Y is geographic north.

The camera is behind and above the plane, tilted by `CAMERA_TILT`, and looks at it.
`cameraPlace()` calculates its place. Its up direction is the heading, so the direction of travel always points up on the screen. It approaches
its place exponentially, except in the first frame, where it jumps there. `verticalFov()`
gives its field of view at the start and on every resize, see
[Scale](scale.md#camera-and-view).

## Errors

`showError()` logs the cause and shows a message in `#error`. The messages are Hungarian;
the quality screen and its button are English. It is used in three cases:

- `start()` fails: WebGL is not available or a `VITE_EARTH_*` setting is wrong.
- `MAX_TEXTURE_SIZE` is below 1024, so not even the 1K maps fit.
- `webglcontextlost`: the browser took away the graphics context. The player has to
  reload the page.

It also stops the running downloads and the rest of the start. A failed download is not
such an error: the [loading screen](loading-screen.md#a-failed-download) shows it with a
retry button.

A missing HTML element throws an error in `requiredElement()`. For `#app` and `#error`
this happens before `showError()` can work, so the message is only in the console.

## Smoke mode

With `--mode smoke`, `start()` also publishes `window.__flightSmoke()` for the
[browser tests](browser-tests.md). A normal build does not contain it.
