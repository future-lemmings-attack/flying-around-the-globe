# Graphics quality

Before the flight the game measures the device and recommends a detail level for the
Earth: 1K, 2K or 4K; 8K and 16K can be chosen [during the flight](#8k-and-16k). The player accepts it or picks another level, and sees the data size
of the choice and the guide of the detected [controls](controls.md). No picture of the
Earth is requested before the start button is pressed. A returning player can skip this
screen, see [The saved mode](#the-saved-mode). The level can also be changed
[during the flight](#changing-during-the-flight), and in the automatic mode the game
[reacts to the speed](#the-automatic-mode-during-the-flight).

The chosen level decides which files the [loading screen](loading-screen.md) waits for.
The globe is drawn from the maps of this level, see [Earth surface](earth-surface.md). The
builds without the Earth package always draw `earth.png`, so there the level has no effect. A capable device can start at 4K on 3G and return to it after a temporary slowdown.

## Files

| File                           | Role                                                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `src/earth/quality.ts`         | Limits, data sizes and the decision. No DOM or WebGL, tested with Vitest                                    |
| `src/earth/graphicsProbe.ts`   | Draws the test scene and collects the frame times                                                           |
| `src/qualityScreen.ts`         | The screen: options, sizes, control guide and start button                                                  |
| `src/qualityStorage.ts`        | Reads, saves and removes the saved mode                                                                     |
| `src/earth/qualitySwitch.ts`   | `createQualitySwitch()`: replaces the four maps during the flight                                           |
| `src/qualityPanel.ts`          | `createQualityPanel()`: the panel of the flight                                                             |
| `src/earth/adaptiveQuality.ts` | `createAdaptiveQuality()`: the decisions of the automatic mode. No DOM, WebGL or clock                      |
| `src/automaticQuality.ts`      | `startAutomaticQuality()`: measures the frames of the flight, shows the messages and the offer              |
| `src/main.ts`                  | `selectResolution()` reads the browser signals, decides whether the screen is needed and connects the parts |
| `index.html`                   | The `#quality` form, the `#measuring` status, the `#change-quality` button and the `#quality-panel`         |

| Function                                                                       | Result                                                                                                  |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `supportedResolutions(maxTextureSize)`                                         | The levels that fit into a texture, in ascending order                                                  |
| `recommendResolution(samples, signals)`                                        | The recommended level, or `undefined` if not even 1K is supported                                       |
| `highestRecommended(signals)`                                                  | The highest level of the automatic mode, whatever the speed is; `undefined` if not even 1K is supported |
| `neighbourLevel(level, step)`                                                  | The next higher (`1`) or lower (`-1`) level, or `undefined`                                             |
| `frameStatistics(samples)`                                                     | The median and the 95th percentile of frame times                                                       |
| `measureFrameTimes(renderer, signal)`                                          | The frame times in milliseconds; rejects if it is cancelled or the drawing fails                        |
| `textureWidth(level)`                                                          | The width of the maps in pixels                                                                         |
| `parseQualityMode(value)`                                                      | The mode if the saved text is valid, otherwise `undefined`                                              |
| `readQualityMode()`, `saveQualityMode(mode)`, `clearQualityMode()`             | The saved mode; they never throw                                                                        |
| `formatSize(bytes)`                                                            | The size as text in MiB, with two decimals                                                              |
| `mapBytes(level)`                                                              | The size of the four maps of a level in bytes                                                           |
| `chooseResolution(form, maxTextureSize, controlScheme, recommendation, saved)` | The level that is valid when the player presses the start button, and whether it was the automatic mode |

## The probe

`measureFrameTimes()` draws a textured globe with the renderer of the game, so it uses
the real drawing surface and pixel ratio. The place and the field of view of the camera are also
those of the game, see [Scale](scale.md#camera-and-view), and the globe has as many triangles as
the [terrain](terrain.md#raising-the-globe). The textures are generated, and nothing is
downloaded.

1. The first 5 frame intervals are the warm-up and are left out.
2. The next intervals are the samples. 60 samples make a complete measurement.
3. After 2000 ms the probe ends with the samples it has, even if the browser drew no
   frame at all.
4. If the page was in the background, the interval that contains this time and the next
   one are left out. The time limit keeps running.

Its length can be printed in the terminal, see [Startup performance](startup-performance.md).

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

| Signal                                                                       | Highest level          |
| ---------------------------------------------------------------------------- | ---------------------- |
| `MAX_TEXTURE_SIZE` below 4096 / below 2048                                   | 2K / 1K                |
| `VITE_EARTH_RESOLUTION`                                                      | its value; empty is 4K |
| shorter side of the window below 600 CSS pixels                              | 2K                     |
| `navigator.hardwareConcurrency` of 2 or less                                 | 2K                     |
| `navigator.deviceMemory` below 4                                             | 2K                     |
| `navigator.connection.saveData` is on                                        | 2K                     |
| `navigator.connection.effectiveType` reports a value other than `3g` or `4g` | 2K                     |

Not every browser provides the processor, memory and network signals. A missing one has
no effect.

`VITE_EARTH_RESOLUTION` limits only the recommendation. The player can still pick every
level that `MAX_TEXTURE_SIZE` allows.

## Data sizes

`EARTH_SIZES` in `src/earth/quality.ts` holds the package version and the size of the five
files that a level needs: its `land.webp`, `ocean.webp`, `surface.png` and `lakes.png`, and
the shared `terrain.bin`.

| Level | Bytes     | MiB  |
| ----- | --------- | ---- |
| 1K    | 662,042   | 0.63 |
| 2K    | 1,519,264 | 1.45 |
| 4K    | 4,300,449 | 4.10 |

- **They are constants**, because the manifest is not in Git, and downloading it would be
  an Earth request before the start.
- **They must follow the package version.** A test fails if `EARTH_SIZES.version` differs
  from `earth-assets.lock.json`. It cannot check the bytes; see
  [Changing the version](earth-assets.md#changing-the-version).
- **The deployed builds without the package** download only `earth.png`, whichever level is
  chosen. The shown sizes do not apply to them.

## The screen

- Its text is English, so the form has `lang="en"`. The rest of the page is Hungarian.
- The automatic mode is selected first. In this mode the start button waits for the
  recommendation.
- The other levels can be used during the measurement. Starting cancels the probe.
- The recommendation changes only the label of the automatic mode, never the selection.
- The `#quality-size` line shows the size of the level that would start now: the picked
  one, or the recommended one in automatic mode. Until the recommendation arrives, it says
  that the size is known after the measurement. Screen readers announce its changes.
- Levels that do not fit into a texture are disabled. The label gives the reason with the
  needed width and the limit of the device, for example 4096 and 2048 pixels.
- A supported level above the recommendation can be picked and started.
- The guide of the detected controls is above the start button. The controls cannot be
  chosen here.
- The HUD is hidden, and the controls and the frame loop do not exist until the
  [first frame](loading-screen.md#the-first-frame).

## The saved mode

With "Remember my choice" the start button saves the selected mode in `localStorage`, under
the key `earth-quality`. The value is `auto`, `1k`, `2k` or `4k`, and nothing else is
stored. The automatic mode is saved as `auto`, not as the recommended level.

At the next start the first matching row decides:

| Order | Case                                           | Result                                    |
| ----- | ---------------------------------------------- | ----------------------------------------- |
| 1     | not even 1K is supported                       | error message                             |
| 2     | the address ends with `#choose-quality`        | quality screen                            |
| 3     | nothing is saved, or the value is wrong        | quality screen                            |
| 4     | a saved level that the device supports         | starts at once, without the probe         |
| 5     | a saved level that the device does not support | quality screen, in automatic mode         |
| 6     | saved `auto`                                   | new probe behind `#measuring`, then start |

- **A saved level may be above the recommendation.** The player chose it, so only
  `MAX_TEXTURE_SIZE` can refuse it.
- **Removing:** clearing the checkbox removes the saved mode at once. Starting without the
  checkbox removes it too, even a wrong value.
- **Changing during the flight:** if a mode is saved, a successful change saves the new level instead
  of it, also instead of `auto`. If nothing is saved, nothing is written.
- **The way back to the screen:** `restartWithChooser()` adds `#choose-quality` to the address and
  reloads the page, so the flight starts again. The screen removes the mark from the address, and
  the next reload follows the saved mode again. "Restart with the quality screen" in the panel calls
  it, and so does "Change quality" until the panel takes over.
- **Blocked storage:** even reading the `localStorage` property can throw.
  `src/qualityStorage.ts` turns every error into a console warning, so the game starts, but
  nothing is remembered. The mark is in the address for the same reason.

## Changing during the flight

"Change quality" is visible during the flight, and from the beginning if the screen was skipped.
Until the first frame, and always in the builds without the Earth package, it reloads the page with
the quality screen. After the first frame it opens the panel `#quality-panel`, and the flight goes on.

`createQualityPanel(quality, maxTextureSize, restart, onChoice)` connects the panel. It shows the
levels up to 4K with the size of their four maps (`mapBytes()`, without the shared terrain), marks the
visible one, and disables the unsupported ones. `offer()` adds [8K and 16K](#8k-and-16k). Every choice calls `onChoice()` first, which ends the
automatic mode. It returns `markCurrent()`, for changes from outside, `choose()`, which changes the level like a
button, and `close()`;
`start()` uses the latter so that this panel and the [destination](destination.md#the-panel) are not open together.

`createQualitySwitch()` replaces the maps. `change(level, onProgress)` works like this:

1. `loadMaps()` downloads the new maps, see [Earth assets](earth-assets.md#loading-and-progress).
   The old globe stays visible.
2. The new maps are copied to the graphics card, one in a frame, so the flight does not stop for all
   of them together.
3. `setMaps()` changes the uniforms of the maps in one step, so no frame mixes two levels. The terrain, the
   waves and the foam are not touched.
4. The old maps are disposed, with their pictures in the memory.

| Case                                   | Result                                                                      |
| -------------------------------------- | --------------------------------------------------------------------------- |
| a map cannot be downloaded or uploaded | `change()` rejects; the new set is disposed and the old globe stays visible |
| another level is chosen meanwhile      | the first `change()` stops and returns `"cancelled"`                        |
| the visible level is chosen            | the running change stops, nothing is downloaded                             |
| the game stops (`showError()`)         | the running change stops                                                    |

- **The message:** after a failure the panel opens even if the player closed it, and tells which level
  could not be loaded and which one is visible. After a 429 it tells how long to wait. Nothing is
  retried by itself.
- **The memory:** until step 4 both sets are in the memory. This is the price of keeping the old
  globe after a failure.

## 8K and 16K

The two highest levels are large downloads, so only the player chooses them. The automatic mode
never starts at, offers or switches to them.

- **Offer:** `loadAvailability()` reads `manifest.json` after the first frame. The panel shows a
  level only if all its files are listed, with its download size. With a package such as v1.3.0
  neither button appears.
- **Device:** both need a maximum texture size of 8192, because 16K is loaded as two halves, see
  [Earth surface](earth-surface.md#two-halves-at-16k). 16K also warns that it needs very much
  graphics memory: about 2.2 GiB if nothing is compressed.
- **Shared ocean:** 8K and 16K use the same `8k/ocean.webp`, which is not downloaded again.
- **Saved mode:** a saved 8K or 16K starts at 4K and changes to it when the manifest has arrived,
  unless the player chose a level meanwhile. The quality screen has no option for them and keeps
  "Automatic" selected. A failure keeps the saved value.
- **Full graphics memory:** `createUpload()` of `src/earth/textureUpload.ts` asks WebGL for its
  error after every map. The change then fails like a failed download.
- **Lost context:** if 8K or 16K is visible or loading, `createContextRecovery()` of
  `src/earth/contextRecovery.ts` pauses the flight, goes down to 4K when the browser restores the
  context, and continues. If it is not restored in 10 seconds, the game shows its usual message,
  and a saved 8K or 16K becomes 4K, so that the next start does not fail the same way. At lower
  levels a lost context ends the flight as before.

## The automatic mode during the flight

If the flight started with "Automatic" or with a saved `auto`, the game watches its own frame times:

| The flight             | Result                                                                    |
| ---------------------- | ------------------------------------------------------------------------- |
| is slow for 10 seconds | the level becomes one lower, with a short message                         |
| is fast for 30 seconds | the next level is offered; it is downloaded only if the player accepts it |
| anything else          | nothing                                                                   |

The values are constants at the top of `src/earth/adaptiveQuality.ts`. Their list and the measurements
behind them are in [Performance baseline](performance-baseline.md#adaptive-quality).

1. **Windows.** The frame times are collected in windows of 5 seconds. A window is slow if its median is
   above 40 ms (25 FPS), and fast if it reaches the limits of 4K in [the decision](#the-decision). Two slow
   or six fast windows in a row are needed, and any other window starts the counting again.
2. **A single long frame does not matter.** The median ignores it, and it counts at most
   `LONGEST_FRAME_MS` in the length of the window, so it cannot fill one alone.
3. **The background is left out.** A `visibilitychange` drops the frame that contains it and starts the
   observation again.
4. **Waiting.** `SETTLE_MS` after the start and `COOLDOWN_MS` after every change, also after a failed one,
   nothing is measured. After a 429 the wait is at least as long as the server asked. The time is counted
   from the frames, not from a clock, so it does not pass in the background.
5. **During a change** the frames are not samples, because the download itself disturbs them.

`createAdaptiveQuality({ quality, highest, onNotice })` decides, and `createQualitySwitch()` replaces the
maps, exactly as after a choice in the panel. The decision never touches a texture.

- **What is offered:** at most `highestRecommended()`, the limit of the automatic mode at the start. A phone
  or a player who saves data is therefore never offered 4K. The panel still allows it.
- **"Not now":** the level is not offered again in this flight.
- **The manual mode is never overruled.** A flight that starts with a fixed level is not measured at all. Any
  choice in the panel, even of the visible level, ends the automatic mode until the next start. "Restart
  with the quality screen" brings it back.
- **The saved mode stays `auto`** after an automatic change and after an accepted offer.
- **Failures:** the old globe stays. The player is told only if they accepted the offer; a failed
  lowering is logged in the console and can be repeated after the wait.
- **A lower level helps only a little.** In the measurements the level and the water both changed the frame
  time by less than 15%. The number of pixels matters more, but the game does not change it.

In smoke mode `__flightSmoke().automatic` tells whether the mode is on, and `__addFrame(ms)` gives the
decision a frame time without drawing, so a test can pass minutes of flight at once.

## Errors

| Case                          | Result                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `MAX_TEXTURE_SIZE` below 1024 | Message in `#error`; no probe, no screen and no download                                |
| Wrong `VITE_EARTH_RESOLUTION` | The start fails before the screen; the console names the variable                       |
| The probe fails               | Logged in the console; the recommendation is at most 2K                                 |
| The WebGL context is lost     | The probe stops, and the usual message asks for a reload; a saved `auto` does not start |

A device so slow that it draws fewer than 5 samples in 2 seconds gets 2K, not 1K. The
player can still pick 1K.

## Before you change it

- **The limits are measured only on fast devices.** They are constants at the top of
  `src/earth/quality.ts`. The KAN-48 measurements on a computer and a phone support them, but the
  limits of 1K are not proven on a slow device, see
  [Performance baseline](performance-baseline.md#thresholds). After changing one, update
  the tables above and `tests/quality.test.ts`.
- **Do not use `MeshStandardMaterial` in the probe.** Three.js creates an internal
  texture for it, which stays in the renderer after the material is freed.
- **Frame times are tied to the display.** A 30 Hz display or a battery saver gives about
  33 ms per frame, so the recommendation is 2K even on a fast device.
- **Read `import.meta.env` values one by one.** Passing the whole object puts every
  `VITE_` value into the public build.

- **Keep the names of the options and of the button.** `e2e/startGame.ts` finds them by
  their text, and most browser tests start the game with it.

The tests are in `tests/quality.test.ts`, `tests/qualityStorage.test.ts`,
`tests/quality-switch.test.ts`, `tests/adaptive-quality.test.ts`, `e2e/loading.e2e.ts`,
`e2e/quality-switch.e2e.ts` and `e2e/adaptive-quality.e2e.ts`; see
[Browser tests](browser-tests.md#controlling-the-time).
