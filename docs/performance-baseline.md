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
failed attempt leaves nothing behind. A change of the quality reloads the page;
`e2e/flight-report.e2e.ts` checks that 1K, 4K and then 1K again hold the same numbers.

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
  Fewer pixels or no water would help more. This is a question for the adaptive quality.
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

The messages of the diagnostics are not among them. They exist only on the dev server and never
reach the deployed site.

## Request limit

**Proposal for KAN-58: 150 requests in 60 seconds for one IP address**, only for `/earth/*`.

- One player needs at most 15 requests in the worst case: the 14 measured ones and the rivers.
- Several players can share an address, for example in a school. We assume ten players who
  start in the same minute, each with a failure and a retry: 10 × 15 = 150.
- This is exactly the limit, so there is no reserve. Before the rivers it was 140. One player alone
  reaches it after 15 normal starts in a minute.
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
