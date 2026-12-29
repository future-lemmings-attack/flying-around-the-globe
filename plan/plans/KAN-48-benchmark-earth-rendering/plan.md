Spec: plan/spec/KAN-48-benchmark-earth-rendering/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-48 megvalósítás: repülési riport és mérőoldal

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, god node. Csak a mérési mód kezdőpontja és a kiolvasható
  renderer kerül bele, mindkettő buildben kiesik. A képkocka-ciklus nem változik.
- `createStartupRecorder()`: a `controllable()` indítja a repülési mérőt.
- `startupReports()`: két üzenetet figyel, ezért új neve `diagnosticReports()`. Hívója: `vite.config.ts`.
- `src/earth/quality.ts`: a küszöbök csak akkor változnak, ha a mérések indokolják.
- `scripts/earth-server.ts`: nem változik, a mérőszerver elé kerül.

## 1. AC-tesztek (red) — kész

Fájlok: `tests/flight-report.test.ts`, `tests/benchmark-results.test.ts`, `e2e/flight-report.e2e.ts`
(új), `tests/docs.test.ts`, `tests/build-env.test.ts` (bővül). A `watchTraffic()` a közös
`e2e/startupReport.ts` fájlba kerül, a `startVite()` több változót is átvesz.

Red: hiányoznak a modulok, a mérőoldal és a leírások. Az AC10 és AC11 tesztje már most teljesülhet,
ezek a kikapcsolt állapotot és a buildet védik.

`tests/flight-report.test.ts`:

```ts
// The windows, the statistics and the text of the flight report, without a browser.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  createFrameWindows,
  formatFlightReport,
  percentile95,
  SAMPLE_CAPACITY,
  WINDOW_MS,
  type FlightReport,
  type FrameSummary,
} from "../src/diagnostics/flightReport.ts";

/** Adds the frame times and returns the finished windows. */
function run(times: Iterable<number>) {
  const windows = createFrameWindows();
  return [...times]
    .map((time) => windows.add(time))
    .filter((summary): summary is FrameSummary => summary !== undefined);
}
const steady = (count: number, time: number) =>
  Array.from({ length: count }, () => time);

const report: FlightReport = {
  resolution: "2k",
  activeSeconds: 15,
  ...run([...steady(94, 50), ...steady(3, 100)])[0],
  ...{ drawCalls: 41, triangles: 312_345, textures: 23, geometries: 57 },
  memory: { method: "performance.memory.usedJSHeapSize", bytes: 73_400_320 },
};

test("KAN-48 AC6: 15 seconds of frames give exactly three windows", () => {
  const windows = run(steady(300, 50));
  assert.equal(windows.length, 3);
  assert.deepEqual(
    windows.map(({ frames }) => frames),
    [100, 100, 100],
  );
  // The windows follow the whole time, so uneven frames do not shift them.
  assert.equal(run(steady(Math.ceil(15_000 / 16.7), 16.7)).length, 3);
  assert.equal(run(steady(Math.ceil(60_000 / 33.4), 33.4)).length, 12);
});

test("KAN-48 AC6: a long stop gives one window, not several", () => {
  assert.equal(run([100, 17_000]).length, 1);
  assert.equal(run([100, 17_000, 2000]).length, 1);
  assert.equal(run([100, 17_000, 3000]).length, 2);
});

test("KAN-48 AC7: FPS, average and 95th percentile", () => {
  assert.equal(WINDOW_MS, 5000);
  const [{ fps, averageMs, p95Ms, frames }] = run([
    ...steady(94, 50),
    ...steady(3, 100),
  ]);
  assert.equal(frames, 97);
  assert.ok(Math.abs(fps - 97 / 5) < 1e-9);
  assert.ok(Math.abs(averageMs - 5000 / 97) < 1e-9);
  assert.equal(p95Ms, 50);
  assert.equal(percentile95([5, 1, 3]), 5);
  assert.equal(percentile95(steady(19, 1).concat(9)), 1);
  assert.equal(percentile95(steady(18, 1).concat(9, 9)), 9);
});

test("KAN-48 AC8: the number of stored samples stays within the capacity", () => {
  const windows = run(steady(3 * 5000 * 2, 0.5));
  assert.equal(windows.length, 3);
  for (const { frames, samples, averageMs } of windows) {
    assert.equal(frames, 10_000);
    assert.equal(samples, SAMPLE_CAPACITY);
    assert.equal(averageMs, 0.5);
  }
  // The newest samples are kept.
  const slow = steady(1000, 1);
  assert.equal(run([...slow, ...steady(2000, 2)])[0].p95Ms, 2);
  assert.ok(run(steady(300, 50)).every(({ samples }) => samples === 100));
});

test("KAN-48 AC7: the text has every field with its unit", () => {
  const text = formatFlightReport(report);
  assert.match(text, /^Earth flight report: 2K, 15 s/);
  for (const part of [
    ...["19.4 FPS", "97 frames", "51.5 ms average", "50.0 ms P95"],
    ...[`97 of ${SAMPLE_CAPACITY} samples`, "41 draw calls"],
    ...["312345 triangles", "23 textures", "57 geometries"],
    "70.0 MiB (performance.memory.usedJSHeapSize)",
  ])
    assert.ok(text.includes(part), `${part} in ${text}`);
  assert.match(
    formatFlightReport({ ...report, memory: null }),
    /memory +not available in this browser/,
  );
});
```

`tests/benchmark-results.test.ts`:

```ts
// The calculations and the tables of the benchmark page, without a browser.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  busiestWindow,
  formatBenchmark,
  median,
  type BenchmarkResult,
} from "../e2e/benchmark/results.ts";

const counts = { textures: 20, geometries: 50 };
const result: BenchmarkResult = {
  device: { browser: "Test/1.0", graphics: "Test GPU", cores: 8, memory: 8 },
  view: { width: 1280, height: 720, pixelRatio: 1.5 },
  diagnostics: false,
  interrupted: false,
  starts: [
    { level: "2k", cache: "cold", loadMs: 900 },
    { level: "2k", cache: "cold", loadMs: 1100 },
    { level: "2k", cache: "cold", loadMs: 5000 },
    { level: "2k", cache: "warm", loadMs: 800 },
  ],
  flights: [
    {
      ...{ level: "4k", water: true, fps: 60, averageMs: 16.67, p95Ms: 17.2 },
      ...{ heapBytes: 52_428_800, drawCalls: 40, triangles: 1000, ...counts },
    },
    {
      ...{ level: "4k", water: false, fps: 60, averageMs: 16.6, p95Ms: 17 },
      ...{ heapBytes: null, drawCalls: 40, triangles: 1000, ...counts },
    },
  ],
  retry: { level: "2k", straight: counts, retried: counts },
  requests: [
    { file: "2k/land.webp", atMs: 0 },
    { file: "2k/lakes.png", atMs: 1 },
    { file: "2k/lakes.png", atMs: 700 },
    { file: "wave-a.png", atMs: 1500 },
    { file: "cities/cities.json", atMs: 12_000 },
  ],
  probes: [
    { samples: 60, medianMs: 16.7, p95Ms: 18, durationMs: 1100, level: "4k" },
    { samples: 60, medianMs: 16.6, p95Ms: 19, durationMs: 1100, level: "4k" },
  ],
};

test("KAN-48 AC5: the busiest window counts the requests inside it", () => {
  assert.equal(busiestWindow([], 1000), 0);
  assert.equal(busiestWindow([0, 1, 2, 700, 1500], 1000), 4);
  // A window of 1000 ms does not contain both of its ends.
  assert.equal(busiestWindow([0, 1000], 1000), 1);
  assert.equal(busiestWindow([1500, 0, 700], 1000), 2);
});

test("KAN-48 AC2: a single slow start does not change the median", () => {
  assert.equal(median([5000, 900, 1100]), 1100);
  assert.equal(median([1, 2]), 1.5);
});

test("KAN-48 AC2, AC4, AC5: the tables contain every result", () => {
  const text = formatBenchmark(result);
  for (const row of [
    "| 2K | cold | 3 | 1100 | 900–5000 |",
    "| 2K | warm | 1 | 800 | 800–800 |",
    "| 4K | on | 60.0 | 16.7 | 17.2 | 50.0 MiB | 40 | 1000 | 20 | 50 |",
    "| 4K | off | 60.0 | 16.6 | 17.0 | not available | 40 | 1000 | 20 | 50 |",
    "| 2K | 20 / 50 | 20 / 50 | yes |",
    "| 5 | 3 | 4 | 5 |",
    "| 1 | 60 | 16.7 | 18.0 | 1100 | 4K |",
  ])
    assert.ok(text.includes(row), `${row} in\n${text}`);
  assert.match(text, /diagnostics off/);
  assert.match(text, /Test GPU/);
  assert.doesNotMatch(text, /interrupted/);
  assert.match(
    formatBenchmark({ ...result, interrupted: true }),
    /interrupted/,
  );
});

test("KAN-48: control characters and table borders of a page are removed", () => {
  const text = formatBenchmark({
    ...result,
    device: { ...result.device, graphics: "a\u001b[2J|b\nc" },
  });
  assert.doesNotMatch(text.replaceAll("\n", ""), /\p{Cc}/u);
  assert.equal(
    text.split("\n").length,
    formatBenchmark(result).split("\n").length,
  );
});
```

`e2e/flight-report.e2e.ts`:

```ts
// The reports during the flight, the resources after a retry and a change of the quality,
// and the benchmark page. See docs/performance.md.
import { expect, test, type Page } from "@playwright/test";
import type { WebGLRenderer } from "three";
import { startVite, type ViteServer } from "./debugServer.ts";
import { watchTraffic } from "./startupReport.ts";

test.use({ viewport: { width: 320, height: 240 } });

/** 15 seconds between frames, and the two frames in which the measurement starts. */
const FLIGHT = 15_000 + 2 * 50;
const speed = (page: Page) => page.locator("#speed");
const count = (text: string, part: string) => text.split(part).length - 1;

/**
 * Starts the flight with a clock that only the test moves, 50 ms between two frames.
 * Input: the page, the address of the game and the saved graphics mode.
 */
async function startWithClock(page: Page, url: string, mode: string) {
  await page.clock.install({ time: 0 });
  await page.addInitScript((value) => {
    localStorage.setItem("earth-quality", value);
    window.requestAnimationFrame = (callback) =>
      window.setTimeout(() => callback(performance.now()), 50);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  }, mode);
  await page.clock.pauseAt(1000);
  await page.goto(url);
  await expect(async () => {
    await page.clock.runFor(50);
    expect(await speed(page).isVisible()).toBe(true);
  }).toPass({ intervals: [20] });
}

test("KAN-48 AC6, AC7: 15 seconds of flight print three reports and nothing between them", async ({
  page,
}) => {
  const server = await startVite(["--mode", "smoke"], {
    VITE_EARTH_DEBUG: "true",
  });
  try {
    const traffic = watchTraffic(page);
    await startWithClock(page, server.url, "1k");
    await page.clock.runFor(FLIGHT);
    const flights = () => count(server.output(), "Earth flight report");
    await expect.poll(flights).toBe(3);
    await page.waitForTimeout(500);
    expect(flights()).toBe(3);
    expect(count(server.output(), "Earth startup report")).toBe(1);
    expect(traffic.messages).toHaveLength(4);
    const text = server.output().split("Earth flight report")[1];
    expect(text).toMatch(/: 1K, 5 s/);
    expect(text).toMatch(/20\.0 FPS, 100 frames/);
    expect(text).toMatch(/50\.0 ms average, 50\.0 ms P95/);
    expect(text).toMatch(
      /[1-9]\d* draw calls, [1-9]\d* triangles, [1-9]\d* textures, [1-9]\d* geometries/,
    );
    expect(text).toMatch(/MiB \(performance\.memory\.usedJSHeapSize\)/);
  } finally {
    await server.stop();
  }
});

test("KAN-48 AC10: without the switch 15 seconds of flight send nothing", async ({
  page,
}) => {
  const server = await startVite(["--mode", "smoke"], {
    VITE_EARTH_DEBUG: "false",
  });
  try {
    const traffic = watchTraffic(page);
    await startWithClock(page, server.url, "auto");
    await page.clock.runFor(FLIGHT);
    await page.waitForTimeout(500);
    expect(traffic.messages).toEqual([]);
    expect(traffic.diagnostics).toEqual([]);
    expect(server.output()).not.toContain("Earth flight report");
  } finally {
    await server.stop();
  }
});

test.describe("KAN-48 in benchmark mode", () => {
  let server: ViteServer;
  test.beforeAll(async () => {
    server = await startVite(["--mode", "smoke"], {
      VITE_EARTH_DEBUG: "false",
      VITE_EARTH_BENCHMARK: "true",
    });
  });
  test.afterAll(() => server?.stop());

  /** Waits until the water has started, then reads the resources of the renderer. */
  const resources = async (page: Page) => {
    await expect
      .poll(() =>
        page.evaluate(() => {
          const { __flightSmoke: state } = window as unknown as {
            __flightSmoke?: () => { waterTime: number; foamTime: number };
          };
          return state ? Math.min(state().waterTime, state().foamTime) : 0;
        }),
      )
      .toBeGreaterThan(1);
    return page.evaluate(async () => {
      const path = "/e2e/benchmark/resources.ts";
      const { countResources } = (await import(
        path
      )) as typeof import("./benchmark/resources.ts");
      return countResources(
        (window as unknown as { __earthRenderer: WebGLRenderer })
          .__earthRenderer,
      );
    });
  };
  /** Starts a level on the quality screen. */
  const choose = async (page: Page, level: string) => {
    await page.getByRole("radio", { name: new RegExp(`– ${level}`) }).check();
    await page.getByRole("button", { name: "Start flight" }).click();
  };

  test("KAN-48 AC8: a retry and a change of the quality keep no resources", async ({
    page,
  }) => {
    await page.goto(server.url);
    await choose(page, "1K");
    const straight = await resources(page);
    expect(straight.textures).toBeGreaterThan(7);

    for (const level of ["4K", "1K"]) {
      await page.getByRole("button", { name: "Change quality" }).click();
      await choose(page, level);
      expect(await resources(page), level).toEqual(straight);
    }

    await page.route(/\/lakes\.png/, (route) => route.fulfill({ status: 500 }));
    await page.reload();
    await choose(page, "1K");
    const retry = page.getByRole("button", { name: "Retry" });
    await expect(retry).toBeVisible();
    await page.unroute(/\/lakes\.png/);
    await retry.click();
    expect(await resources(page)).toEqual(straight);
  });

  test("KAN-48 AC2, AC4, AC5: the benchmark page prints every table", async ({
    page,
  }) => {
    await page.goto(
      // The address works without the slash at the end too.
      `${server.url}/e2e/benchmark?seconds=1&warmup=1&repeats=1&probes=2`,
    );
    // A click or a key of the user would change the route.
    await expect(page.locator("iframe")).toHaveAttribute("inert", "");
    await expect
      .poll(() => server.output(), { timeout: 170_000 })
      .toContain("End of the benchmark");
    const text = server.output();
    expect(text).not.toContain("Benchmark failed");
    expect(text).toContain("diagnostics off");
    for (const level of ["1K", "2K", "4K"]) {
      expect(text).toMatch(new RegExp(`\\| ${level} \\| cold \\| 1 \\| \\d+`));
      expect(text).toMatch(new RegExp(`\\| ${level} \\| warm \\| 1 \\| \\d+`));
      for (const water of ["on", "off"])
        expect(text).toMatch(
          new RegExp(`\\| ${level} \\| ${water} \\| [\\d.]+ \\| [\\d.]+`),
        );
    }
    // The resources after a retry are those of a straight start.
    expect(text).toMatch(/\| 2K \| (\d+ \/ \d+) \| \1 \| yes \|/);
    // Five files, five again after the failure, three of the water and the city list.
    expect(text).toMatch(/\| 14 \| \d+ \| \d+ \| 14 \|/);
    expect(text).toMatch(/\| 2 \| \d+ \| [\d.]+ \| [\d.]+ \| \d+ \| [124]K \|/);
    // The saved quality of the developer is untouched.
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({});
  });

  test("KAN-48 AC9: the overhead run flies the same level repeatedly", async ({
    page,
  }) => {
    const before = server.output().length;
    await page.goto(
      `${server.url}/e2e/benchmark/?suite=overhead&seconds=1&warmup=1&repeats=2`,
    );
    const text = () => server.output().slice(before);
    await expect
      .poll(text, { timeout: 100_000 })
      .toContain("End of the benchmark");
    expect(text()).toMatch(/\| 2K \| cold \| 2 \|/);
    expect(count(text(), "| 2K | on |")).toBe(2);
  });
});
```

`tests/docs.test.ts`, új teszt:

```ts
test("KAN-48 AC12: the flight report and the benchmark are documented", () => {
  const guide = read("docs/performance.md");
  for (const topic of [
    ...["VITE_EARTH_DEBUG=true", "npm run benchmark", "`fps`", "`averageMs`"],
    ...["`p95Ms`", "`samples`", "`capacity`", "`drawCalls`", "`triangles`"],
    ...["`textures`", "`geometries`", "`memory`", "MiB", "ms", "phone"],
    ...["suite=overhead", "view=phone", "src/diagnostics/flightReport.ts"],
    ...["scripts/benchmark-server.ts", "e2e/benchmark/"],
  ])
    assert.ok(guide.includes(topic), topic);
  const readme = read("README.md");
  for (const name of ["performance", "performance-baseline"]) {
    assert.doesNotMatch(read(`docs/${name}.md`), /[áéíóöőúüű]/i);
    assert.ok(readme.includes(`(docs/${name}.md)`), name);
  }
});

test("KAN-48 AC1, AC3, AC4, AC5, AC9: the baseline has every result", () => {
  const baseline = read("docs/performance-baseline.md");
  for (const heading of [
    ...["## Devices", "## Flight", "## Startup", "## Retry", "## Probe"],
    ...["## Thresholds", "## Requests", "## Request limit"],
    "## Overhead of the diagnostics",
  ])
    assert.ok(baseline.includes(`${heading}\n`), heading);
  const flight = baseline.split("## Flight\n")[1].split("\n## ")[0];
  for (const level of ["1K", "2K", "4K"])
    for (const water of ["on", "off"])
      assert.match(
        flight,
        new RegExp(`\\| ${level} +\\| ${water} +\\| [\\d.]+`),
      );
});
```

## 2. Ablakok, statisztika és szöveg — kész

- Fájl: `src/diagnostics/flightReport.ts` (új), `vitest.config.ts`, `docs/COVERAGE.md`.
- Változás: fix méretű mintapuffer, 5 másodperces ablakok, FPS, átlag, P95, a riport szövege.
- AC: AC6, AC7, AC8. Teszt: `tests/flight-report.test.ts`.

## 3. Repülési mérő és kiírás (magas kockázat) — kész

- Fájlok: `src/diagnostics/flightRecorder.ts` (új), `startupRecorder.ts`, `scripts/diagnostics-server.ts`,
  `vite.config.ts`, `e2e/startup.perf.ts` (repülési riport a tesztfuttatóban).
- AC: AC6, AC7, AC10, AC11. Teszt: `e2e/flight-report.e2e.ts`, `tests/build-env.test.ts`,
  `e2e/startup-report.e2e.ts`.

## 4. Mérőoldal és mérőszerver (magas kockázat) — kész

- Fájlok: `e2e/benchmark/index.html`, `main.ts`, `results.ts`, `scripts/benchmark-server.ts` (új),
  `src/main.ts`, `vite.config.ts`, `package.json`.
- AC: AC2, AC4, AC5, AC8, AC9. Teszt: `tests/benchmark-results.test.ts`, `e2e/flight-report.e2e.ts`.

## 5. Mérés valódi eszközön — kész

- Windowsos Chrome, Intel UHD és RTX 3050 Ti, asztali és telefon méretű nézet, majd a diagnosztika
  ára felváltva be- és kikapcsolva. Telefon: a fejlesztő végzi a leírás alapján.
- Fájl: `docs/performance-baseline.md` (új); `src/earth/quality.ts` csak indokolt esetben.
- AC: AC1, AC3, AC4, AC5, AC9. Teszt: `tests/docs.test.ts` „KAN-48 AC1…", és a jegyzőkönyv.

## 6. Dokumentáció — kész

- Fájlok: `docs/performance.md` (új), `README.md`, `docs/architecture.md`, `docs/browser-tests.md`,
  `docs/startup-performance.md`, `docs/graphics-quality.md`.
- AC: AC12. Teszt: `tests/docs.test.ts` „KAN-48 AC12".

Minden feladat ellenőrzése: az érintett tesztek, `npm run typecheck`, `npm run lint`,
`npm run format:check`.

## Lefedettség

| AC   | Feladat | Teszt                                                                       |
| ---- | ------- | --------------------------------------------------------------------------- |
| AC1  | 5       | `docs.test.ts` AC1 (asztali); a telefonos sor a fejlesztő mérése            |
| AC2  | 4       | `benchmark-results.test.ts` AC2, `flight-report.e2e.ts` AC2                 |
| AC3  | 5       | `docs.test.ts` AC3, jegyzőkönyv; véglegesítés a telefonos mérés után        |
| AC4  | 4, 5    | `flight-report.e2e.ts` AC4, `docs.test.ts` AC4                              |
| AC5  | 4, 5    | `benchmark-results.test.ts` AC5, `flight-report.e2e.ts` AC5, `docs.test.ts` |
| AC6  | 2, 3    | `flight-report.test.ts` AC6, `flight-report.e2e.ts` AC6                     |
| AC7  | 2, 3    | `flight-report.test.ts` AC7, `flight-report.e2e.ts` AC7                     |
| AC8  | 2, 4    | `flight-report.test.ts` AC8, `flight-report.e2e.ts` AC8                     |
| AC9  | 4, 5    | `flight-report.e2e.ts` AC9, `docs.test.ts` AC9                              |
| AC10 | 3       | `flight-report.e2e.ts` AC10                                                 |
| AC11 | 3, 4    | `build-env.test.ts` KAN-48 AC11                                             |
| AC12 | 6       | `docs.test.ts` AC12                                                         |

## Graphify queries

- 2–3. feladat: `graphify explain "createStartupRecorder()"`, `graphify explain "startupReports()"`
- 4. feladat: `graphify explain "createHandler()"`, `graphify explain "measureFrameTimes()"`
- 5. feladat: `graphify explain "recommendResolution()"`
- 6. feladat: `graphify query "graphics quality decision limits data sizes"`
