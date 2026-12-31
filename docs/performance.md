# Performance

This document describes the report during the flight and the benchmark that compares levels,
devices and versions. The report of the start is in
[Startup performance](startup-performance.md), and the measured values are in the
[Performance baseline](performance-baseline.md).

Everything here uses only the local dev server and the local Earth package, never the
deployed Worker.

## The flight report

```bash
VITE_EARTH_DEBUG=true npm run dev
```

After every 5 seconds of active flight one report appears in the terminal, after the single
report of the start. The rules of the switch are in
[Startup performance](startup-performance.md#the-switch). `npm run test:perf` prints three of
them in the terminal of the test runner too.

```text
Earth flight report: 2K, 5 s
  speed       63.7 FPS, 319 frames
  frame time  15.7 ms average, 20.9 ms P95 (319 of 2048 samples)
  last frame  191 draw calls, 293624 triangles, 14 textures, 194 geometries
  memory      110.1 MiB (performance.memory.usedJSHeapSize)
```

| Field                    | Unit   | Meaning                                                                             |
| ------------------------ | ------ | ----------------------------------------------------------------------------------- |
| `resolution`             |        | The level of the start                                                              |
| `activeSeconds`          | s      | Active flight since the start                                                       |
| `frames`                 | number | Frames of these 5 seconds                                                           |
| `fps`                    | 1/s    | Frames divided by the active time                                                   |
| `averageMs`              | ms     | Average time between two frames                                                     |
| `p95Ms`                  | ms     | 95th percentile, nearest rank: 95% of the stored frame times are not longer         |
| `samples`, `capacity`    | number | Stored frame times, and the size of the buffer                                      |
| `drawCalls`, `triangles` | number | Of the last frame                                                                   |
| `textures`, `geometries` | number | Objects on the graphics card. They tell nothing about their bytes                   |
| `memory`                 | bytes  | JavaScript heap, printed in MiB with the method, or "not available in this browser" |

- **Active flight:** the time in the background does not count, and the frame after the
  return is left out.
- **Memory:** only browsers based on Chromium have `performance.memory`, and they round the
  value. It contains neither the pictures nor the memory of the graphics card, which no
  browser tells.
- **Fixed buffer:** 2048 frame times are enough for 5 seconds with 400 frames per second.
  Above that the oldest ones are replaced, but `fps` and `averageMs` still use every frame.
- **One message for a report:** nothing is written or sent for a single frame.

## The benchmark

```bash
npm run benchmark
```

Open `/e2e/benchmark/` on the printed address and leave the page in the foreground. After
about three minutes the tables appear in the terminal, ready for the
[Performance baseline](performance-baseline.md). The page opens the real game in a frame again
and again:

1. **Startup:** each level three times with a cold and three times with a warm cache, from the
   first Earth request to the visible HUD.
2. **Flight:** each level with and without the moving water. After 3 seconds of warm-up it
   measures 10 seconds. Every flight starts at the Mozambique Channel (22° S, 44° E) towards
   the north, so land, shores and ocean are visible. The rivers and the names of the cities
   are on, as in the game.
3. **Retry:** the textures and geometries after a failed attempt and a retry, next to those of a
   straight start, and the time of every Earth request.
4. **Probe:** the [graphics probe](graphics-quality.md#the-probe) of the game five times.

| Parameter        | Effect                                                          | Default |
| ---------------- | --------------------------------------------------------------- | ------- |
| `view=phone`     | The game gets a frame of 390 × 844 pixels                       | window  |
| `suite=overhead` | Only cold starts and flights in 2K with water, see below        | all     |
| `suite=rivers`   | Only flights in 2K with water, without and with the rivers      | all     |
| `suite=lights`   | Only flights in 2K with water, without and with the city lights | all     |
| `suite=adaptive` | Windows of the automatic mode and repeated changes, see below   | all     |
| `rest`           | Seconds after every change in the adaptive suite                | 6       |
| `repeats`        | Starts of each kind; in the overhead suite also the flights     | 3       |
| `warmup`         | Seconds before the measurement of a flight                      | 3       |
| `seconds`        | Length of a measured flight                                     | 10      |
| `probes`         | Number of probes                                                | 5       |

For example: `http://localhost:5173/e2e/benchmark/?view=phone&repeats=5`.

### Comparing the rivers

`?suite=rivers&repeats=6` flies the same route again and again, alternately without and with the
[rivers](rivers.md), so a warmer computer slows both down. The
rivers are on by default, so the page switches them off for the flights without them. The route starts at 36° N, 19° E to the
north, passes the Danube at Budapest and then crosses Central and Northern Europe. The last table
compares the medians of the flights. One draw call more and more triangles show that the rivers
were really drawn. The page gives the start to the game in its address (`from=36,19`); the game
reads it only with `npm run benchmark`.

If both rows are at the limit of the display, the result only says that the rivers fit into the
time of a frame. Use a larger window to see their cost.

### Comparing the city lights

`?suite=lights&repeats=6` does the same with the [city lights](day-night.md#the-city-lights), which are off by
default, so the page switches them on for every second flight. The flight is by day: the shader reads
the map and does the same work at any time of the day. One texture more shows that the map is used.
Add `view=phone` for the picture of a phone.

### The automatic mode

`?suite=adaptive&repeats=5` measures what the rules of the
[automatic mode](graphics-quality.md#the-automatic-mode-during-the-flight) depend on. It takes about seven
minutes:

1. **Windows:** flights of 60 seconds (`seconds`) in 1K and 4K, with and without the moving water. The frame
   times are divided and rated by the code of the game. The table shows the smallest and the largest median
   and P95 of the windows, and how many windows are slow and fast. A flight lasts at least one complete window:
   a frame counts at most 250 ms, so with very long frames this takes more than 5 seconds.
2. **Changes:** 1K → 2K → 4K → 2K → 1K in one flight, `repeats` times, with the buttons of the panel. A frame
   is disturbed if it is more than 1.5 times as long as the P95 of the second before the change.
3. **Resources:** the textures and geometries before and after all the changes. They must be equal.

The game runs with a fixed level, so the automatic mode does not disturb the measurement.

### Comparable results

- Use the same device, browser, window size and display, with the charger connected.
- Close other programs and do not touch the computer. If the page got into the background,
  the result says "interrupted": repeat it.
- Clicks and keys do not reach the game, so every flight has the same route. The draw calls
  and geometries of the rows should be almost equal; if they are not, repeat the run.
- The display limits the speed: 60 Hz gives at least 16.7 ms, 144 Hz at least 6.9 ms. Two
  results at this limit do not show which one is faster.
- Below 20 frames per second the game slows down instead of making larger steps, so the
  route is shorter.
- A frame of the size of a phone is not a phone. It only shows the effect of fewer pixels.

Repeat it at every milestone that changes the drawing or the loading, and add the results to
the baseline.

### On a phone

The dev server runs on the computer, and the phone only opens the page.

- **Android with a USB cable:** turn on USB debugging on the phone. In Chrome on the computer
  open `chrome://inspect`, choose **Port forwarding**, and add port `5173` with the address
  `localhost:5173`. Then open `http://localhost:5173/e2e/benchmark/` on the phone. This also
  works if the server runs in WSL.
- **Any phone on the same Wi-Fi:** run `npm run benchmark -- --host` and open the printed
  network address with `/e2e/benchmark/`. The server is then visible to the whole network,
  so stop it afterwards. In WSL the address is not reachable from outside until Windows
  forwards the port.

Turn off the battery saver, keep the screen on and the phone upright. If the result says
"interrupted" although nobody touched the phone, reload the page there: opening it from the
computer can count as an interruption. The tables appear on the computer.

### Overhead of the diagnostics

The page measures from outside, in the same way with and without the diagnostics. Run the
suite `?suite=overhead&repeats=4` alternately with these two commands, at least three times
each, because the speed of a device changes with its temperature:

```bash
npm run benchmark
VITE_EARTH_DEBUG=true npm run benchmark
```

## Files

| File                                | Role                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `src/diagnostics/flightReport.ts`   | Fields, `createFrameWindows()` and `formatFlightReport()`, without DOM     |
| `src/diagnostics/flightRecorder.ts` | `startFlightRecorder()`: frame times, renderer and memory of the browser   |
| `scripts/diagnostics-server.ts`     | `diagnosticReports()`: Vite plugin that prints both reports                |
| `scripts/benchmark-server.ts`       | `benchmark()`: Vite plugin that prints the tables and changes some answers |
| `e2e/benchmark/`                    | The page (`main.ts`), its tables (`results.ts`) and `countResources()`     |
| `src/main.ts`                       | `benchmarking`: the other start and the readable renderer                  |
| `e2e/flight-report.e2e.ts`          | Tests of the report, the switch and the page                               |

The game does not know what is measured. The page adds `water`, `cache` and `fail` to its
address, the browser sends them in the `Referer` header, and `benchmark()` refuses the water
textures, ignores the cached copy, or fails one request.

## Before you change it

- **Nothing of this may get into a build.** The recorder is loaded behind the condition
  described in [Startup performance](startup-performance.md#before-you-change-it), and
  `benchmarking` uses `import.meta.hot` in the same way. `tests/build-env.test.ts` checks it.
- **The recorder has its own frame callback**, so the loop of the game stays as it is.
- **`countResources()` draws one frame with every object visible.** An object gets to the
  graphics card when it is first seen, so without this the number would depend on the clouds.
- **Vite allows one dev server per project.** `npm run benchmark` uses `--bypass-lock`, so it
  can run next to `npm run dev`, but then they share the computer.
