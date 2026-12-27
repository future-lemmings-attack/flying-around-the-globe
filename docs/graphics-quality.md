# Graphics quality

Before the flight the game measures the device and recommends a detail level for the
Earth: 1K, 2K or 4K. The player accepts it or picks another level. No picture of the
Earth is requested before the start button is pressed.

The game still flies with `earth.png`, so **the chosen level has no visible effect yet**.
The choice is not saved either: every start measures again.

## Files

| File                         | Role                                                                  |
| ---------------------------- | --------------------------------------------------------------------- |
| `src/earth/quality.ts`       | Limits and the decision. No DOM or WebGL, tested with Vitest          |
| `src/earth/graphicsProbe.ts` | Draws the test scene and collects the frame times                     |
| `src/qualityScreen.ts`       | The screen: options, recommendation and start button                  |
| `src/main.ts`                | `selectResolution()` reads the browser signals and connects the parts |
| `index.html`                 | The elements of the screen, in the `#quality` form                    |

| Function                                            | Result                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| `supportedResolutions(maxTextureSize)`              | The levels that fit into a texture, in ascending order                           |
| `recommendResolution(samples, signals)`             | The recommended level, or `undefined` if not even 1K is supported                |
| `measureFrameTimes(renderer, signal)`               | The frame times in milliseconds; rejects if it is cancelled or the drawing fails |
| `chooseResolution(form, supported, recommendation)` | The level that is valid when the player presses the start button                 |

## The probe

`measureFrameTimes()` draws a textured globe with the renderer of the game, so it uses
the real drawing surface and pixel ratio. The textures are generated, and nothing is
downloaded.

1. The first 5 frame intervals are the warm-up and are left out.
2. The next intervals are the samples. 60 samples make a complete measurement.
3. After 2000 ms the probe ends with the samples it has, even if the browser drew no
   frame at all.
4. If the page was in the background, the interval that contains this time and the next
   one are left out. The time limit keeps running.

The geometry, the material and the textures are freed after success, timeout,
cancellation and error alike.

## The decision

The frame times give a level. The first matching row counts:

| Samples     | Condition                                               | Level |
| ----------- | ------------------------------------------------------- | ----- |
| at least 5  | median above 40 ms                                      | 1K    |
| at least 20 | 95th percentile above 80 ms                             | 1K    |
| all 60      | median up to 20 ms and 95th percentile up to 34 ms      | 4K    |
| any         | everything else, including a timeout or too few samples | 2K    |

The percentile is the nearest rank: element `ceil(0.95 * n)` in ascending order. Then the
lowest of these limits applies:

| Signal                                           | Highest level          |
| ------------------------------------------------ | ---------------------- |
| `MAX_TEXTURE_SIZE` below 4096 / below 2048       | 2K / 1K                |
| `VITE_EARTH_RESOLUTION`                          | its value; empty is 4K |
| shorter side of the window below 600 CSS pixels  | 2K                     |
| `navigator.hardwareConcurrency` of 2 or less     | 2K                     |
| `navigator.deviceMemory` below 4                 | 2K                     |
| `navigator.connection.saveData` is on            | 2K                     |
| `navigator.connection.effectiveType` is not `4g` | 2K                     |

Not every browser provides the processor, memory and network signals. A missing one has
no effect.

`VITE_EARTH_RESOLUTION` limits only the recommendation. The player can still pick every
level that `MAX_TEXTURE_SIZE` allows.

## The screen

- The automatic mode is selected first. In this mode the start button waits for the
  recommendation.
- The other levels can be used during the measurement. Starting cancels the probe.
- The recommendation changes only the label of the automatic mode, never the selection.
- Levels that do not fit into a texture are disabled and say so.
- It covers the HUD. The controls and the frame loop are created only after the start.

## Errors

| Case                          | Result                                                            |
| ----------------------------- | ----------------------------------------------------------------- |
| `MAX_TEXTURE_SIZE` below 1024 | Message in `#error`; no probe, no screen and no download          |
| Wrong `VITE_EARTH_RESOLUTION` | The start fails before the screen; the console names the variable |
| The probe fails               | Logged in the console; the recommendation is at most 2K           |
| The WebGL context is lost     | The probe stops, and the usual message asks for a reload          |

A device so slow that it draws fewer than 5 samples in 2 seconds gets 2K, not 1K. The
player can still pick 1K.

## Before you change it

- **The limits are provisional.** They are constants at the top of
  `src/earth/quality.ts`, waiting for the KAN-48 measurements. After changing one, update
  the tables above and `tests/quality.test.ts`.
- **Do not use `MeshStandardMaterial` in the probe.** Three.js creates an internal
  texture for it, which stays in the renderer after the material is freed.
- **Frame times are tied to the display.** A 30 Hz display or a battery saver gives about
  33 ms per frame, so the recommendation is 2K even on a fast device.
- **Read `import.meta.env` values one by one.** Passing the whole object puts every
  `VITE_` value into the public build.

The tests are in `tests/quality.test.ts` and `e2e/loading.e2e.ts`; see
[Browser tests](browser-tests.md#controlling-the-time).
