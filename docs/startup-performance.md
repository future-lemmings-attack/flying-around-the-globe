# Startup performance

A developer can see in the terminal how long the graphics probe and the loading of the
Earth took. There are two ways:

| Command                             | Output                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `VITE_EARTH_DEBUG=true npm run dev` | One report in this terminal after every successful start in your browser |
| `npm run test:perf`                 | Six reports: 1K, 2K and 4K, each with an empty and with a warm cache     |

The game itself shows nothing of it, and nothing leaves the computer. The same switch also
turns on the report during the flight, see [Performance](performance.md).

## The switch

`VITE_EARTH_DEBUG` works on every branch. Set it for one command as above, or in the file
`.env.development.local`, which Git ignores. Restart the dev server after changing it.

Only the exact value `true` counts. Otherwise the browser does not even download the
diagnostic module, so there is no mark, timer or message. The probe of the
[quality screen](graphics-quality.md#the-probe) belongs to the game and always runs.

## What is measured

| Section                | Start                                         | End                                              |
| ---------------------- | --------------------------------------------- | ------------------------------------------------ |
| `probeMs`              | The graphics probe starts                     | It has all samples, or its time limit is over    |
| `loadToControllableMs` | The downloads of the successful attempt start | The first frame is drawn, the player has control |

The time of the player is in neither of them: not the quality screen after the probe, and
not the waiting for the Retry button. A failed start makes no report.

"Drawn" means that the drawing commands were given; the graphics card may finish a moment
later. The report is made after the first frame was shown, so it does not delay it.

## The report

| Field                  | Meaning                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `version`              | Version of the Earth package                                                                             |
| `resolution`           | The level that was started                                                                               |
| `probe`                | `completed`, `cancelled` (started before its end), `failed`, or `skipped` (a saved level needs no probe) |
| `probeMs`              | Milliseconds; `null` unless the probe is `completed`                                                     |
| `loadToControllableMs` | Milliseconds                                                                                             |
| `attempts`             | Attempts to download, with the successful one                                                            |
| `cache`                | `cold`: all five files were downloaded, `warm`: none, `mixed`: some, `unknown`: the browser gave no data |
| `networkBytes`         | Traffic of the five requests. The browser counts the headers of each answer as 300 bytes                 |
| `fileBytes`            | Size of the five files, wherever they came from                                                          |
| `requests`             | For each file: start after the start of the loading, duration, traffic, size, and network or cache       |
| `device`               | Browser, graphics device, logical processors, memory and `MAX_TEXTURE_SIZE`                              |
| `view`                 | Size of the window in CSS pixels, and the pixel ratio of the drawing                                     |

The files that are loaded during the flight (waves, noise, rivers, cities) are not in the report.

The terminal shows the same values as text:

```text
Earth startup report: v1.3.0, 2K
  graphics probe        1084 ms (completed)
  load to controllable  1909 ms (attempt 1)
  cache                 cold
  network traffic       1520764 bytes
  size of the files     1519264 bytes
    2k/land.webp        at 2 ms, took 6 ms, network, 218976 of 218676 bytes
```

## The measurement of every level

`npm run test:perf` uses `playwright.perf.config.ts` and its own server on port 4174. The
normal browser tests do not run it.

- **Cache:** each level gets a new browser context, so the first start is cold. The second
  start in the same context is warm. The local server gives every file an `ETag` and answers an unchanged one with 304,
  see [Earth assets](earth-assets.md#the-local-server).
- **Package:** it measures your own package. Without a valid one, as in CI, it uses the
  small sample, and the header of each report says so. The times and sizes of the sample
  say nothing about the real one.
- **Size target:** the four maps and shared terrain may total at most 2 MiB for 2K or 4,300,449 bytes for 4K. The 4K limit matches the v1.3.0 package. 1K has no target.
  The real files must also have the sizes in `EARTH_SIZES`, see
  [Data sizes](graphics-quality.md#data-sizes).
- **Times are never judged.** The test browser draws without a graphics card, so the
  numbers are good for comparing two versions on one machine. For the speed of a real
  device use the switch and your own browser.
- **CI:** start the [Startup performance](workflows.md#startup-measurement-startup-performanceyml)
  workflow by hand.

## Files

| File                                 | Role                                                               |
| ------------------------------------ | ------------------------------------------------------------------ |
| `src/diagnostics/startupReport.ts`   | Fields, `summarizeRequests()` and `formatReport()`, without DOM    |
| `src/diagnostics/startupRecorder.ts` | `createStartupRecorder()`: Performance marks, device, sending      |
| `src/main.ts`                        | `recorder`: loads the module and marks the borders of the sections |
| `scripts/diagnostics-server.ts`      | `diagnosticReports()`: Vite plugin that prints the reports         |
| `e2e/startup.perf.ts`                | The measurement of every level                                     |
| `e2e/startup-report.e2e.ts`          | Tests of the report and of the switch                              |

The recorder sends the report through the connection that Vite already has with the page
(`import.meta.hot`). It also keeps it in the `earth:startup-report` performance mark, from
which the tests read it.

## Before you change it

- **Keep the condition in `main.ts` as it is.** Every build replaces `import.meta.hot`
  with `undefined`, also with `NODE_ENV=development`, so the module and its calls
  disappear from the preview and from production. `import.meta.env.DEV` would not be
  enough. `tests/build-env.test.ts` checks the output of the build.
- **Load the module only with `import()`** behind that condition. Use `import type` for the
  types.
- **Keep the control character filter** in `formatReport()`: the text comes from a web page
  and goes to a terminal.
- **Vite allows one dev server per project.** The additional test servers therefore use
  `--bypass-lock`.
