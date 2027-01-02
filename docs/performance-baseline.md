# Performance baseline

Results of the benchmark described in [Performance](performance.md#the-benchmark). Add a new
section with the date and the version when you repeat it; do not overwrite the old values.

Measured on 2026-12-29, KAN-48, Earth package v1.3.0, diagnostics off.

The game had no rivers yet. Since KAN-50 they are on by default, and so are the names of the cities, so new results contain both. See
[Rivers](#rivers) for their cost and [Requests](#requests) for their request.

## Devices

| Name   | Graphics                        | Computer and display                                                   | Browser    |
| ------ | ------------------------------- | ---------------------------------------------------------------------- | ---------- |
| Intel  | Intel UHD Graphics (integrated) | i7-11800H, 16 GB, 144 Hz, pixel ratio 1.25, charger on                 | Chrome 159 |
| NVIDIA | GeForce RTX 3050 Ti Laptop      | the same computer                                                      | Chrome 159 |
| Phone  | Adreno 710                      | Redmi Note 13 Pro 5G, 8 GB, Android 16, pixel ratio 1.5, USB connected | Chrome 159 |

The browser uses the Intel card for the game unless it is forced to the other one. The window
was 1386 × 788 pixels. "Phone size" is a frame of 390 × 844 pixels on the same computer: it
shows the effect of fewer pixels, **not the speed of a phone**. The game had 406 × 760 pixels on the
real phone.

## Flight

10 seconds after 3 seconds of warm-up, one flight for each row unless noted. The display allows at most
144 FPS, which is 6.9 ms.

Intel, window:

| Level | Water | FPS  | Average ms | P95 ms | Textures | Geometries |
| ----- | ----- | ---- | ---------- | ------ | -------- | ---------- |
| 1K    | on    | 61.4 | 16.3       | 20.9   | 14       | 219        |
| 1K    | off   | 69.6 | 14.4       | 20.9   | 11       | 219        |
| 2K    | on    | 59.7 | 16.7       | 20.9   | 14       | 219        |
| 2K    | off   | 68.9 | 14.5       | 20.9   | 11       | 219        |
| 4K    | on    | 57.0 | 17.5       | 21.0   | 14       | 219        |
| 4K    | off   | 66.7 | 15.0       | 20.9   | 11       | 219        |

The other three combinations. The Intel phone size is the median of three runs:

| Level | Water | Intel, phone size: average / P95 ms | NVIDIA, window: average / P95 ms | NVIDIA, phone size: average / P95 ms |
| ----- | ----- | ----------------------------------- | -------------------------------- | ------------------------------------ |
| 1K    | on    | 8.9 / 10.5                          | 7.9 / 16.7                       | 6.9 / 7.1                            |
| 1K    | off   | 10.3 / 10.5                         | 8.7 / 16.7                       | 6.9 / 7.1                            |
| 2K    | on    | 10.3 / 10.5                         | 6.9 / 7.1                        | 6.9 / 7.1                            |
| 2K    | off   | 10.3 / 10.5                         | 6.9 / 7.1                        | 6.9 / 7.1                            |
| 4K    | on    | 10.3 / 10.5                         | 6.9 / 7.1                        | 6.9 / 7.1                            |
| 4K    | off   | 10.3 / 10.5                         | 6.9 / 7.1                        | 6.9 / 7.1                            |

Phone, one uninterrupted run. Chrome drew at most 60 FPS there, which is 16.7 ms:

| Level | Water | FPS  | Average ms | P95 ms | Textures | Geometries |
| ----- | ----- | ---- | ---------- | ------ | -------- | ---------- |
| 1K    | on    | 60.0 | 16.7       | 16.7   | 14       | 140        |
| 1K    | off   | 60.1 | 16.6       | 16.7   | 11       | 141        |
| 2K    | on    | 60.1 | 16.6       | 16.7   | 14       | 141        |
| 2K    | off   | 59.8 | 16.7       | 16.7   | 11       | 141        |
| 4K    | on    | 59.7 | 16.8       | 16.7   | 14       | 141        |
| 4K    | off   | 60.1 | 16.6       | 16.7   | 11       | 141        |

- **The phone reached its limit in every row,** so these numbers do not show how much reserve it
  has. Its temperature was 29 °C at the end; a long flight was not measured.
- **The level hardly changes the speed:** from 1K to 4K the average grew by 1.2 ms on the
  Intel card.
- **The water costs more than the level:** 1.9 to 2.5 ms on the Intel card in the window.
- **The number of pixels matters most:** in the phone size the same card needed 6.9 to 10.4 ms,
  and neither the level nor the water made a visible difference.
- **NVIDIA in 1K** was slower than in 4K. This cannot come from the level, so it is a
  disturbance of the computer.
- **Every frame** had about 200 draw calls and 294,000 triangles in the window, and about 150
  draw calls in the phone size.
- **The flights of a first run in the Intel phone size were discarded:** two of them had 82 and 124 draw
  calls instead of about 150, so they did not show the same scene. Since then the benchmark
  lets no click or key reach the game.
- **One run stopped** because a game did not start within 60 seconds. It did not happen in the
  next nine runs, and its cause is unknown. The error now says what the game showed.
- **Memory:** `performance.memory.usedJSHeapSize` was between 84 and 380 MiB in these flights. It depended on
  the time of the last cleaning by the browser and on the earlier runs of the page, not on the
  level, so it cannot be used to compare levels. The phone always reported 256.5 MiB, because Chrome
  gives only a rounded value without a special flag. The memory of the graphics card is not available.

## Rivers

Measured on 2026-12-29, KAN-50, Earth package v1.3.0, diagnostics off, with
[`suite=rivers`](performance.md#comparing-the-rivers): 2K with water, the same route past Budapest,
alternately without and with the rivers. The window was 1280 × 720 pixels at pixel ratio 1, in
headless Chrome 161 in WSL on the computer above. The values are medians of the flights.

Intel UHD Graphics, at most 60 FPS, which is 16.7 ms:

| Rivers | Flights | Average ms | P95 ms | Draw calls | Triangles |
| ------ | ------- | ---------- | ------ | ---------- | --------- |
| off    | 5       | 16.7       | 16.8   | 190        | 293,622   |
| on     | 5       | 16.7       | 16.7   | 191        | 369,570   |

GeForce RTX 3050 Ti Laptop, with the same limit:

| Rivers | Flights | Average ms | P95 ms | Draw calls | Triangles |
| ------ | ------- | ---------- | ------ | ---------- | --------- |
| off    | 5       | 16.7       | 16.8   | 190        | 293,622   |
| on     | 5       | 16.7       | 16.7   | 191        | 369,570   |

No graphics card, the processor draws (llvmpipe):

| Rivers | Flights | Average ms | P95 ms | Draw calls | Triangles |
| ------ | ------- | ---------- | ------ | ---------- | --------- |
| off    | 6       | 187.0      | 200.1  | 230        | 293,430   |
| on     | 6       | 205.8      | 216.7  | 231        | 369,378   |

- **Both cards stayed at the limit of 60 FPS,** so the rivers fit into the time of a frame there. The
  limit hides their exact cost.
- **Drawn by the processor** the rivers took 18.8 ms, 10% more. This is the only pair without a limit.
  It does not tell the cost on a graphics card.
- **Larger pictures and runs without the limit did not finish** in this headless browser. Repeat the
  suite in a normal browser window, like the other flights, and on the phone to get the real cost.
- These rows cannot be compared with the other flights: the route, the window and the browser differ.

## City lights

Measured on 2026-12-30, KAN-55, Earth package v1.3.0, diagnostics off, with
[`suite=lights`](performance.md#comparing-the-city-lights): 2K with water, the same route past Budapest,
alternately without and with the lights, 8 seconds for each flight, at pixel ratio 1, in headless Chrome 161
in WSL on the computer above. The values are medians of the flights.

GeForce RTX 3050 Ti Laptop, at most 60 FPS, which is 16.7 ms:

| Picture    | City lights | Flights | Average ms | P95 ms | Draw calls | Triangles |
| ---------- | ----------- | ------- | ---------- | ------ | ---------- | --------- |
| 1280 × 720 | off         | 3       | 16.7       | 16.8   | 182        | 369,552   |
| 1280 × 720 | on          | 3       | 16.7       | 16.7   | 175        | 369,554   |
| 390 × 844  | off         | 3       | 16.7       | 16.8   | 74         | 369,336   |
| 390 × 844  | on          | 3       | 16.7       | 16.7   | 66         | 369,320   |

Intel UHD Graphics, with the same limit:

| Picture   | City lights | Flights | Average ms | P95 ms | Draw calls | Triangles |
| --------- | ----------- | ------- | ---------- | ------ | ---------- | --------- |
| 390 × 844 | off         | 3       | 16.7       | 16.7   | 74         | 369,336   |
| 390 × 844 | on          | 3       | 16.7       | 16.7   | 66         | 369,320   |

No graphics card, the processor draws (llvmpipe):

| Picture    | City lights | Flights | Average ms | P95 ms | Draw calls | Triangles |
| ---------- | ----------- | ------- | ---------- | ------ | ---------- | --------- |
| 1280 × 900 | off         | 3       | 208.5      | 233.4  | 198        | 369,312   |
| 1280 × 900 | on          | 3       | 218.9      | 233.4  | 198        | 369,296   |
| 390 × 844  | off         | 3       | 99.2       | 116.7  | 127        | 369,170   |
| 390 × 844  | on          | 3       | 103.4      | 116.7  | 127        | 369,170   |

- **On the graphics cards** the frame times with and without the lights are equal within the noise. The limit
  of the display hides the exact cost.
- **Drawn by the processor** the lights took 5% more in the window and 4% more in the size of a phone.
- **Missing:** the game did not start on the Intel card in the size of a window in this headless browser,
  with the lights still off. **No real phone was measured**; the size of a phone only shows the effect of fewer pixels. Run
  `?suite=lights&repeats=6` on the phone before you rely on its speed.

## Adaptive quality

Measured on 2026-12-29 and 2026-12-30, KAN-52, Earth package v1.3.0, diagnostics off, at 1280 × 720 pixels and
pixel ratio 1 in headless Chrome in WSL, on the computer above. These are the values of the
[automatic mode](graphics-quality.md#the-automatic-mode-during-the-flight) and where they come from. The
constants are in `src/earth/quality.ts` and `src/earth/adaptiveQuality.ts`; times are in milliseconds:

| Constant            | Value | Why                                                                                                                               |
| ------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------- |
| `SLOW_MEDIAN`       | 40    | 25 FPS. The slowest graphics card flew at 17.5 ms, the processor at 250 ms or more. The exact place between them is an assumption |
| `SMOOTH_MEDIAN`     | 20    | The limit of the probe. Every flight on a graphics card stayed below it                                                           |
| `SMOOTH_PERCENTILE` | 34    | The limit of the probe. The worst P95 on a graphics card was 21.0 ms                                                              |
| `WINDOW_MS`         | 5000  | Windows of 1 second varied from 167 to 483 ms, windows of 5 seconds from 267 to 367 ms in the same slow flights                   |
| `SLOW_WINDOWS`      | 2     | 10 seconds. A single disturbance, at most 5.3 seconds long, cannot make two windows slow                                          |
| `FAST_WINDOWS`      | 6     | 30 seconds. A safety choice: an offer can wait, and it should not come from a short easy part of the flight                       |
| `SETTLE_MS`         | 5000  | The start of the flight loads the rivers and the cities and prepares the shaders                                                  |
| `COOLDOWN_MS`       | 30000 | More than five times the longest disturbance after a change, 5.3 seconds. The factor is a safety choice                           |
| `LONGEST_FRAME_MS`  | 250   | One frame of 1483 ms was measured in an otherwise fast flight. It must not fill a third of a window                               |

No graphics card, the processor draws (SwiftShader), [`suite=adaptive`](performance.md#the-benchmark).
Windows of 5 seconds; the ranges are the lowest and the highest window:

| Level | Water | Windows | Median ms   | P95 ms       | Longest frame ms | Slow | Fast |
| ----- | ----- | ------- | ----------- | ------------ | ---------------- | ---- | ---- |
| 1K    | on    | 8       | 250.0–316.7 | 516.6–649.9  | 783              | 8    | 0    |
| 1K    | off   | 9       | 250.0–308.3 | 416.7–600.0  | 800              | 9    | 0    |
| 4K    | on    | 6       | 333.3–441.8 | 666.6–1000.0 | 1267             | 6    | 0    |
| 4K    | off   | 7       | 283.3–458.3 | 366.7–816.6  | 867              | 7    | 0    |

GeForce RTX 3050 Ti Laptop, at most 60 FPS, one flight of 60 seconds for each row. Measured with a
throwaway script that rated the same windows, not with the suite:

| Level | Water | Windows | Median ms | P95 ms, at most | Longest frame ms | Slow | Fast |
| ----- | ----- | ------- | --------- | --------------- | ---------------- | ---- | ---- |
| 1K    | on    | 11      | 16.7      | 16.8            | 33               | 0    | 11   |
| 1K    | off   | 11      | 16.7      | 16.8            | 1483             | 0    | 11   |
| 4K    | on    | 11      | 16.7      | 16.8            | 67               | 0    | 11   |
| 4K    | off   | 11      | 16.7      | 16.8            | 100              | 0    | 11   |

Changes of the level during the flight, drawn by the processor, two of each kind. The last column is
the time after the change when the last disturbed frame came:

| Change  | Median ms | Longest ms | Longest frame ms | Last disturbed frame ms |
| ------- | --------- | ---------- | ---------------- | ----------------------- |
| 1K → 2K | 2272      | 2735       | 1150             | 5346                    |
| 2K → 4K | 3606      | 3723       | 1517             | 0                       |
| 4K → 2K | 2742      | 2896       | 917              | 0                       |
| 2K → 1K | 1176      | 1233       | 683              | 4171                    |

- **The replaced maps are freed:** 14 textures and 252 geometries before and after the 8 changes.
- **On the NVIDIA card** a change took 68 to 359 ms, its longest frame was 150 ms, and no disturbance
  followed. The browser closed after nine changes, before the count of the textures could be read.
- **The water costs about as much as the level.** Drawn by the processor in flights of 60 seconds, the average
  was 325.0 ms with and 298.5 ms without it in 1K, and 347.6 and 315.0 ms in 4K: 8 to 9% for the
  water and 5 to 7% for the step from 4K to 1K. A lower level therefore helps a slow device only a little. The
  automatic mode does not touch the water or the number of pixels.
- **The suite did not finish on a graphics card.** The browser hung or closed in every attempt on both
  cards. From the Intel card there are only three windows of 1K with water, all fast at 16.7 ms.
  Repeat the suite in a normal browser window.
- **No measured device flew between 17.5 and 250 ms,** and the phone was not measured again. The rules are
  tested there only with simulated frame times.

## Startup

Median of three starts, from the first Earth request to the visible HUD, in milliseconds:

| Level | Cache | Intel, window | Intel, phone size | NVIDIA, window | NVIDIA, phone size |
| ----- | ----- | ------------- | ----------------- | -------------- | ------------------ |
| 1K    | cold  | 438           | 392               | 373            | 434                |
| 1K    | warm  | 350           | 329               | 346            | 310                |
| 2K    | cold  | 434           | 428               | 457            | 378                |
| 2K    | warm  | 409           | 432               | 376            | 390                |
| 4K    | cold  | 729           | 686               | 633            | 618                |
| 4K    | warm  | 719           | 662               | 636            | 694                |

The same on the phone, with the range of the three starts:

| Level | Cold | Range    | Warm | Range    |
| ----- | ---- | -------- | ---- | -------- |
| 1K    | 484  | 448–487  | 414  | 401–424  |
| 2K    | 561  | 537–599  | 576  | 551–587  |
| 4K    | 981  | 953–1058 | 949  | 878–1070 |

On the computer the first start of each run took 1.0 to 1.5 seconds, because the browser prepared the graphics
card and the shaders. The files came from the same computer, so these times contain almost no
download. On a slow network the size of the level decides.

## Retry

After a failed attempt and a retry in 2K, the graphics card held 14 textures and 251
geometries, exactly as after a straight start. All four combinations and the phone gave the same numbers, so a
failed attempt leaves nothing behind. `e2e/flight-report.e2e.ts` checks that changing
from 1K to 4K and back during the flight holds the same numbers.

## Probe

The probe of the game five times in each combination:

| Combination        | Samples | Median ms | P95 ms  | Length ms | Recommended |
| ------------------ | ------- | --------- | ------- | --------- | ----------- |
| Intel, window      | 60      | 6.9       | 7.1     | 485–525   | 5 × 4K      |
| Intel, phone size  | 60      | 6.9       | 7.0–7.1 | 486–531   | 5 × 2K      |
| NVIDIA, window     | 60      | 6.9       | 7.0–7.1 | 478–543   | 5 × 4K      |
| NVIDIA, phone size | 60      | 6.9–7.0   | 7.0–7.1 | 472–522   | 5 × 2K      |
| Phone              | 60      | 16.6–16.7 | 16.7    | 1132–1183 | 5 × 2K      |

The recommendation was the same in every repetition. The phone and the phone size get 2K because the shorter
side is below 600 pixels.

## Thresholds

The time limit and the limits in `src/earth/quality.ts` **did not change**:

| Value                   | Now        | What the measurements say                                                                                                                        |
| ----------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Time limit of the probe | 2000 ms    | 65 intervals take 0.5 s at 144 Hz. On the phone, at 60 Hz, they took 1.1 to 1.2 s. By calculation a complete measurement fits above about 33 FPS |
| 4K: median / P95        | 20 / 34 ms | Both cards got 4K in the window, and the flight in 4K stayed within the same limits: 17.5 / 21.0 ms at worst                                     |
| 1K: median / P95 above  | 40 / 80 ms | Not reached on these devices                                                                                                                     |

They were checked on three graphics cards of two devices, a computer and a phone. On each of
them the recommended level stayed within the limits in the real flight too. What to know:

- **The limits for slow devices are not proven.** No measured device came near 40 or 80 ms, so
  those two values are still an assumption. Measure a weak phone when one is available.
- **The probe is easier than the game.** On the Intel card it took 6.9 ms, at the limit of the
  display, while the flight took 16.3 to 17.5 ms. A device just within 20 ms in the probe may
  therefore fly much slower.
- **A lower level would not help such a device much,** because the level costs about 1 ms.
  Fewer pixels or no water would help more. The [automatic mode](#adaptive-quality) changes only the level.
- **2K is right for the phone although it flies in 4K just as fast:** 4K started 0.4 seconds
  later in the cold start, even without a real download.

## Requests

The Earth requests of one start in 2K, whose first attempt fails and is retried at once. The
player then opens the list of the cities. Times are from the first request, Intel, window:

| Time ms | Requests                      | Number |
| ------- | ----------------------------- | ------ |
| 0       | the five startup files        | 5      |
| 13      | the same five after the retry | 5      |
| 461     | `wave-a`, `wave-b`, `noise`   | 3      |
| 3524    | `cities/cities.json`          | 1      |

That is 14 requests: 13 in the busiest second and 14 in the busiest 10 and 60 seconds, in all
four combinations and on the phone. A start without a failure sends 8, or 9 with the cities. A warm cache sends
the same number, because the browser asks about every file. The game never retries by itself.

**Since KAN-50** every start also requests `rivers/global.geojson` and the list of the cities once,
after the first frame. This makes 15 requests in the worst case, and always 10 without a failure. These
numbers are counted from the code, not measured again with the real package.

**Since KAN-52** the automatic mode can change the level during the flight. A change sends 4 requests. It comes
at the earliest 15 seconds after the start and then at most every 40 seconds, so a player with a very
slow device sends up to 8 more in the first minute: 23 in the worst case. This is calculated too.

The messages of the diagnostics are not among them. They exist only on the dev server and never
reach the deployed site.

## Request limit

**Proposal for KAN-58: 150 requests in 60 seconds for one IP address**, only for `/earth/*`.

- One player needs at most 15 requests to start in the worst case: the 14 measured ones and the rivers.
- Several players can share an address, for example in a school. We assume ten players who
  start in the same minute, each with a failure and a retry: 10 × 15 = 150.
- This is exactly the limit, so there is no reserve. Before the rivers it was 140. One player alone
  reaches it after 15 normal starts in a minute.
- **The automatic mode is not in this number.** Ten players with very slow devices would need 10 × 23 = 230.
  KAN-58 should decide whether to plan for them.
- **Why 60 seconds:** the requests of a start arrive at once, so a window of 10 seconds would
  need almost the same limit, and would allow six times as many requests in a minute. The
  [rate limiting of Workers](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
  allows only 10 or 60 seconds.
- Cloudflare counts separately at each of its locations and only approximately, so this is not
  an exact limit.

The number of players is an assumption, not a measurement. Check it with the real traffic after
the release. The answer to too many requests is 429, which the
[loading screen](loading-screen.md) already handles.

## Overhead of the diagnostics

2K with water on the Intel card in the window, measured from outside with alternating runs. Only
the runs without an interruption count: four with and four without the diagnostics.

| Diagnostics | Flights | Median of the averages ms | Range ms  | Median P95 ms | Median start ms |
| ----------- | ------- | ------------------------- | --------- | ------------- | --------------- |
| off         | 16      | 15.7                      | 13.0–17.8 | 20.9          | 473             |
| on          | 18      | 14.7                      | 13.5–17.5 | 20.9          | 425             |
| difference  |         | −1.0                      |           | 0.0           | −48             |

The diagnostics cannot make the game faster, so the differences are the noise of the computer:
two runs of the same kind differ more. The overhead is therefore too small to be measured this
way.

## G-18 — 4K on 3G, 2027-01-01

The comparison uses game `b2452c3` and generator `825e7ce` before and after the local G-18 changes. The reference is the locked v1.3.0 release with rivers, cities and night assets. Chrome 161 ran in the foreground on a Radeon 680M with 16 logical processors, a 1100 × 680 viewport and pixel ratio 1. Diagnostics were on. Each run used a fresh context with cache disabled. Chromium throttled the local Vite origin to 200,000 B/s down, 93,750 B/s up and 100 ms latency. The harness independently set and checked `navigator.connection.effectiveType` as `3g`. Frame times came from the actual display.

The old game used manual 4K because automatic quality capped 3G at 2K. Transfer counts sum Chromium Network.loadingFinished encoded bytes from navigation through the startup report, including application modules. The timer starts at the first Earth request and ends at control. This local development transfer budget applies only to this setup.

| Build and selection | Run | Rendered | Transfer (bytes) | Time to control (ms) | Flight median (ms) | Flight p95 (ms) |
| ------------------- | --- | -------- | ---------------: | -------------------: | -----------------: | --------------: |
| Reference, manual   | 1   | 4K       |       11,888,229 |             22,217.6 |               16.7 |            16.7 |
| Reference, manual   | 2   | 4K       |       11,888,086 |             22,112.2 |               16.7 |            16.8 |
| Reference, manual   | 3   | 4K       |       11,888,086 |             22,135.7 |               16.7 |            16.7 |
| Reference median    |     | 4K       |       11,888,086 |             22,135.7 |               16.7 |            16.7 |

Compare the median of three valid runs for each metric. The five Earth files must fit the measured 4,300,449 bytes in every run because the artwork is unchanged. For the whole development page, round the largest transfer up to the next 100 kB (11,900,000 bytes) to allow small module and header changes. Round the slowest start up to the next half second (22,500 ms) to allow scheduling variation over the observed 105.4 ms spread. Frame medians were stable and p95 varied by 0.1 ms. Round each up to 17 ms for a 60 Hz display.

Both manifests have SHA-256 `2b6659ea05d1fa3b5fac49e705900de44579ba6c73a1707adc55b5e411750935`. The candidate used the default resolution list and explicitly enabled the same optional layers. The package checker verified all 22 entries. Startup requested only `4k/{land.webp,ocean.webp,surface.png,lakes.png}` and `terrain.bin`. Together they accounted for 4,301,949 bytes in Resource Timing including estimated headers. After control, rivers, cities, waves and noise accounted for another 2,015,275 bytes on that basis. No night texture was requested. No startup used an intermediate map level.

Flight columns use the corresponding run of the benchmark's 4K moving-water case, measured separately from startup. The local browser harness ran `measureFlight("4k", true)` three times and applied `frameStatistics` to each sample array. Each flight started at 22° S, 44° E heading north in constant daylight with rivers and city labels, warmed up for 3 seconds and sampled for 10 seconds. Automatic selection was checked separately in the main game via startup reports and the active quality panel.

### Concurrent workload

During the first candidate series, four software-rendered browser workers and full-resolution generator jobs shared the machine. All three starts chose 4K. Time to control exceeded the budget. The longest Earth request took 21,621 ms or less, close to the reference maximum of 21,616 ms. The extra delay came after download. Keep this series separate from the repeat with the competing tests stopped.

| Automatic run | Transfer (bytes) | Time to control (ms) | Flight median (ms) | Flight p95 (ms) |
| ------------- | ---------------: | -------------------: | -----------------: | --------------: |
| 1             |       11,888,533 |             23,021.2 |               16.7 |            16.8 |
| 2             |       11,888,390 |             22,841.1 |               16.7 |            16.8 |
| 3             |       11,888,390 |             22,690.3 |               16.7 |            16.8 |
| Median        |       11,888,390 |             22,841.1 |               16.7 |            16.8 |

### Visual comparison

These separate 4K captures hold animation time fixed at the starting position so the two renders use the same camera and light. Flight altitude is 0.52 scene units above the surface. The close camera uses the normal 25° tilt and 42° vertical field of view. For the globe comparison the harness moved a copy of the camera to radius 32 looking at the origin. Both PNG pairs match byte for byte. The coastlines, rivers and terrain around Madagascar align and no new seams are visible.

| View         | Reference                                                   | Candidate                                                    |
| ------------ | ----------------------------------------------------------- | ------------------------------------------------------------ |
| Globe        | [Reference globe](performance/G-18/baseline-globe.png)      | [Candidate globe](performance/G-18/candidate-globe.png)      |
| Close flight | [Reference close view](performance/G-18/baseline-close.png) | [Candidate close view](performance/G-18/candidate-close.png) |

### Isolated repeat

The display ran at 144 Hz during the repeat. To compare like with like, the unmodified game from a local archive of `b2452c3` also ran at 144 Hz against the original package. The same browser, network settings, resolution, viewport and route applied. The different Vite roots can affect development module bytes. The budgets set above remain unchanged.

| Build and selection  | Run    | Rendered | Transfer (bytes) | Time to control (ms) | Flight median (ms) | Flight p95 (ms) |
| -------------------- | ------ | -------- | ---------------: | -------------------: | -----------------: | --------------: |
| Reference, manual    | 1      | 4K       |       11,888,761 |             22,176.3 |                6.9 |             7.0 |
| Reference, manual    | 2      | 4K       |       11,888,618 |             22,071.1 |                6.9 |             7.0 |
| Reference, manual    | 3      | 4K       |       11,888,618 |             22,066.8 |                6.9 |             7.0 |
| Reference, manual    | Median | 4K       |       11,888,618 |             22,071.1 |                6.9 |             7.0 |
| Candidate, automatic | 1      | 4K       |       11,888,533 |             22,164.9 |                6.9 |             7.0 |
| Candidate, automatic | 2      | 4K       |       11,888,390 |             22,064.1 |                6.9 |             7.0 |
| Candidate, automatic | 3      | 4K       |       11,888,390 |             22,067.8 |                6.9 |             7.0 |
| Candidate, automatic | Median | 4K       |       11,888,390 |             22,067.8 |                6.9 |             7.0 |

All five checks passed on the isolated repeat. Each start used exactly 4,300,449 Earth bytes. The candidate medians stayed within 11,900,000 total bytes, 22,500 ms to control and 17 ms for each frame statistic. Time to control changed by -3.3 ms against the matching reference. Both versions ran at the display cadence. No cold start failed or fell back to a lower resolution. These measurements cover one computer with simulated 3G.

## Detail terrain of 4K (G-21)

Measured on 1 January 2027 with headless Chromium 161 on the Radeon 680M, 1280 × 720, local dev
server, manual 4K, three 10-second runs each. The startup did not change.

| Terrain | Triangles | Median ms | P95 ms | Longest frame at the swap ms |
| ------- | --------: | --------: | -----: | ---------------------------: |
| Base    |   369,764 |      16.7 |   16.7 |                            - |
| Detail  | 1,174,348 |      16.7 |   16.8 |                      283-317 |

The G-18 limit of 17 ms for each frame statistic holds. The swap stops the picture for about
0.3 s once per change to 4K. Slower devices were not measured.

## 8K and 16K (G-23)

One run with the city lights off and one with them on, 2 January 2027: headless Chromium, AMD Radeon
680M, 1280 × 720, local dev server with a locally built package.

| Level      | Switch time | Longest frame | Frame time, median / p95 | GPU memory, off / on |
| ---------- | ----------- | ------------- | ------------------------ | -------------------- |
| 8K         | 1.4–2.3 s   | 0.3–0.9 s     | 16.7 / 16.8 ms           | 0.8 / 1.0 GiB        |
| 16K        | 5.0–7.1 s   | 0.6–1.3 s     | 16.7 / 16.7 ms           | 2.3 / 2.7 GiB        |
| back to 4K | 0.5–1.2 s   | 0.2–1.1 s     | 16.7 / 16.8 ms           | 0.3–0.5 GiB          |

All runs were limited by the 60 Hz frame rate, so they say nothing about slower devices. The GPU
memory is the growth of the system-wide counters.
