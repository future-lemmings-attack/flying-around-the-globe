Spec: plan/spec/KAN-32-recommend-graphics-quality/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-32 megvalósítás: Recommend Graphics Quality

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat.** God node, közvetlenül hívja a repülés, a
  felhők, az árnyékok és a HUD moduljait. A választó az `earth.png` betöltése elé
  kerül, a képkockaciklus nem változik.
- Böngészős tesztek: a `smoke`, `aircraft`, `compass` és `scale` tesztek arra építenek,
  hogy a játék azonnal elindul. Az 1. feladat közös segédfüggvényre állítja át őket. A
  `cloud-shape` és az `earth-assets` teszt nem indít repülést, ezért nem változik.
- `src/earth/assets.ts`: nem változik, csak az `EarthResolution` típusát használjuk.
- `src/scale.ts`: nem változik, a próba a méreteit olvassa.
- `vitest.config.ts`: **közepes kockázat.** A 100%-os sorlefedettség a
  `src/earth/quality.ts` fájlra is érvényes lesz. A próba és a választó böngészőt
  igényel, ezért nem kerül a mért modulok közé.
- `docs/architecture.md`: a `tests/docs.test.ts` megköveteli, hogy a `src/` mappa minden
  modulját megnevezze, a `src/qualityScreen.ts` fájlt is.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új fájlhoz és függvényhez angol komment:
  cél, bemenet, visszatérési érték.
- A `docs/` mappa dokumentumai angolul készülnek. A felület feliratai magyarok.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Kísérlettel igazolt tények

A lenti tesztkódot a repón kívüli másolatban, eldobható próbamegvalósítással
kipróbáltam:

- A mostani kódon mind a 7 új Vitest-teszt és a 17 új böngészős teszt piros.
- A próbamegvalósítással mind a 41 böngészős teszt zöld, az átállított meglévők is. A 7
  Vitest-tesztből 6 zöld; az AC13 piros maradt, mert a dokumentáció még nem létezik.
- Öt szándékosan elrontott változatot is kipróbáltam. A tesztek jeleznek, ha a
  bemelegítés vagy a háttérben töltött idő a minták közé kerül, ha a próba textúrái nem
  szabadulnak fel, ha hiányzik az időkorlát, és ha a játék az indítás előtt kéri az
  `earth.png` képet.
- **A próba nem használhat `MeshStandardMaterial` anyagot.** A Three.js ehhez egy belső
  textúrát hoz létre, amely az anyag felszabadítása után is a rendererben marad, így az
  AC3 nem teljesülne. A `MeshPhongMaterial` megfelelő.
- A Playwright `page.clock` órájával a mérés független a szoftveres WebGL sebességétől.

## Rögzített interfészek

A tesztek ezekre a nevekre építenek:

| Modul                        | Név                                     | Bemenet és eredmény                                                                                                                                                 |
| ---------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/earth/quality.ts`       | `supportedResolutions(maxTextureSize)`  | a támogatott szintek listája, növekvő sorrendben                                                                                                                    |
| `src/earth/quality.ts`       | `recommendResolution(samples, signals)` | `1k`, `2k`, `4k` vagy `undefined`. A `signals` mezői: `maxTextureSize`, `shorterSide`, és elhagyhatóan `configured`, `cores`, `memory`, `saveData`, `effectiveType` |
| `src/earth/graphicsProbe.ts` | `measureFrameTimes(renderer, signal)`   | Promise a mintákkal. Megszakításkor a jelzés okával, rajzolási hibánál az eredeti hibával utasít el                                                                 |
| smoke mód                    | `__flightSmoke().resolution`            | az indításkor érvényes szint                                                                                                                                        |

## 1. AC-tesztek — kész

**Fájlok:** új `tests/quality.test.ts`, új `e2e/loading.e2e.ts`, új `e2e/startGame.ts`;
módosul az `e2e/smoke.e2e.ts`, `e2e/aircraft.e2e.ts`, `e2e/compass.e2e.ts` és
`e2e/scale.e2e.ts`.

**Változás:** a lenti tesztkód bekerül. A négy meglévő tesztben a `page.goto("/")`
hívást és a válasz ellenőrzését a `startGame(page)` hívás váltja fel. Egy kivétel van: a
`compass.e2e.ts` nagyítást vizsgáló AC27 tesztje csak az elrendezést méri, ezért
változatlan.

**Kritériumok:** AC1–AC13.

**Várt eredmény:** 7 piros Vitest-teszt és 17 piros böngészős teszt, mert a modulok, a
választó és a dokumentum hiányoznak. A négy átállított tesztfájl is piros a 4.
feladatig. A `typecheck` a 3. feladatig hibát jelez a hiányzó modulokra.

**Ellenőrzés:** `npx vitest run tests/quality.test.ts`,
`npx playwright test e2e/loading.e2e.ts`, `npx eslint tests e2e`,
`npx prettier --check tests e2e`.

### `tests/quality.test.ts`

````ts
// Tests of the graphics recommendation rules in src/earth/quality.ts. The frame times
// are simulated, so no browser is needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

/** Imported on demand, so that every test fails on its own while it is missing. */
const quality = () => import("../src/earth/quality.ts");

/** A desktop without any limit; the optional signals are missing. */
const desktop = { maxTextureSize: 4096, shorterSide: 1080 };
/** The same frame time repeated. */
const steady = (count: number, time: number) =>
  Array.from({ length: count }, () => time);
const fast = steady(60, 16.7);

test("AC1: the recommendation uses the median and the 95th percentile", async () => {
  const { recommendResolution } = await quality();
  // The mean is 16.7 ms in the first case and 41 ms in the second one, but only
  // the median and the percentile may count. The order of the samples is mixed.
  const threeSpikes = [...steady(3, 500), ...steady(57, 16.7)];
  assert.equal(recommendResolution(threeSpikes, desktop), "4k");
  const fourSpikes = [...steady(4, 500), ...steady(56, 16.7)];
  assert.equal(recommendResolution(fourSpikes, desktop), "1k");
});

test("AC4: smooth, medium, slow and few samples", async () => {
  const { recommendResolution } = await quality();
  const cases: [string, number[], string][] = [
    ["smooth", fast, "4k"],
    ["at the smooth limits", [...steady(56, 20), ...steady(4, 34)], "4k"],
    ["median above 20 ms", steady(60, 20.1), "2k"],
    ["percentile above 34 ms", [...steady(56, 16.7), ...steady(4, 35)], "2k"],
    ["medium", steady(60, 30), "2k"],
    ["at the slow limit", steady(60, 40), "2k"],
    ["slow", steady(60, 50), "1k"],
    ["stuttering", [...steady(56, 16.7), ...steady(4, 100)], "1k"],
    ["half of the samples", steady(30, 16.7), "2k"],
    ["one sample is missing", steady(59, 16.7), "2k"],
    ["no samples", [], "2k"],
    ["five slow samples", steady(5, 300), "1k"],
    ["four slow samples", steady(4, 300), "2k"],
    ["a spike in 19 samples", [...steady(18, 16.7), 100], "2k"],
    ["two spikes in 20 samples", [...steady(18, 16.7), 100, 100], "1k"],
  ];
  for (const [name, samples, expected] of cases)
    assert.equal(recommendResolution(samples, desktop), expected, name);
});

test("AC4: 4K needs a window with a shorter side of 600 pixels", async () => {
  const { recommendResolution } = await quality();
  const at = (shorterSide: number) =>
    recommendResolution(fast, { ...desktop, shorterSide });
  assert.equal(at(599), "2k");
  assert.equal(at(600), "4k");
});

test("AC5: missing signals do not matter, weak ones limit to 2K", async () => {
  const { recommendResolution } = await quality();
  const missing = {
    cores: undefined,
    memory: undefined,
    saveData: undefined,
    effectiveType: undefined,
  };
  const strong = { cores: 8, memory: 8, saveData: false, effectiveType: "4g" };
  const borderline = { cores: 3, memory: 4 };
  for (const signals of [{}, missing, strong, borderline])
    assert.equal(recommendResolution(fast, { ...desktop, ...signals }), "4k");
  for (const signals of [
    { cores: 2 },
    { memory: 2 },
    { saveData: true },
    { effectiveType: "3g" },
  ]) {
    const all = { ...desktop, ...signals };
    assert.equal(recommendResolution(fast, all), "2k", JSON.stringify(signals));
    // They are upper limits: a slow device still gets 1K.
    assert.equal(recommendResolution(steady(60, 50), all), "1k");
  }
});

test("AC6: the lower of the hardware and VITE_EARTH_RESOLUTION wins", async () => {
  const { recommendResolution } = await quality();
  for (const [maxTextureSize, configured, expected] of [
    [4096, "2k", "2k"],
    [2048, "4k", "2k"],
    [4096, "1k", "1k"],
    [4096, "4k", "4k"],
    [4096, "", "4k"],
    [4096, undefined, "4k"],
  ] as const)
    assert.equal(
      recommendResolution(fast, { ...desktop, maxTextureSize, configured }),
      expected,
      `${maxTextureSize} and ${configured}`,
    );
  for (const configured of ["8k", "4K", "auto"])
    assert.throws(
      () => recommendResolution(fast, { ...desktop, configured }),
      /VITE_EARTH_RESOLUTION/,
    );
});

test("AC7, AC8: MAX_TEXTURE_SIZE excludes the levels that do not fit", async () => {
  const { recommendResolution, supportedResolutions } = await quality();
  for (const [size, levels, expected] of [
    [16384, ["1k", "2k", "4k"], "4k"],
    [4096, ["1k", "2k", "4k"], "4k"],
    [4095, ["1k", "2k"], "2k"],
    [2048, ["1k", "2k"], "2k"],
    [2047, ["1k"], "1k"],
    [1024, ["1k"], "1k"],
    [1023, [], undefined],
  ] as const) {
    assert.deepEqual(supportedResolutions(size), levels, String(size));
    const signals = { ...desktop, maxTextureSize: size };
    assert.equal(recommendResolution(fast, signals), expected, String(size));
  }
});

test("AC13: the graphics quality document covers the probe and its limits", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const text = read("docs/graphics-quality.md");
  for (const topic of [
    ...["src/earth/quality.ts", "src/earth/graphicsProbe.ts"],
    ...["src/qualityScreen.ts", "MAX_TEXTURE_SIZE", "VITE_EARTH_RESOLUTION"],
    ...["2000", "median", "95th percentile", "KAN-48", "deviceMemory"],
    ...["hardwareConcurrency", "saveData", "effectiveType", "600"],
  ])
    assert.ok(text.includes(topic), topic);
  const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
  assert.doesNotMatch(prose, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/graphics-quality.md)"));
  assert.ok(read("vitest.config.ts").includes("src/earth/quality.ts"));
  assert.ok(
    read("docs/architecture.md").includes("src/earth/graphicsProbe.ts"),
  );
  assert.ok(read("docs/browser-tests.md").includes("e2e/loading.e2e.ts"));
});
````

### `e2e/startGame.ts`

```ts
// Shared by the browser tests that need the flying game.
import { expect, type Page } from "@playwright/test";

/**
 * Opens the game and leaves the quality screen. It picks 1K by hand, so the test does
 * not wait for the graphics probe.
 * Input: the page of the test.
 */
export async function startGame(page: Page) {
  expect((await page.goto("/"))?.ok()).toBe(true);
  await page.getByRole("radio", { name: /– 1K/ }).check();
  await page.getByRole("button", { name: "Repülés indítása" }).click();
}
```

### `e2e/loading.e2e.ts`

```ts
// The quality screen before the flight and the graphics probe behind it.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 800, height: 600 } });

type Probe = typeof import("../src/earth/graphicsProbe.ts");
interface TestWindow {
  /** Milliseconds between two frames; 0 stops the frames. */
  __pace: number;
  __flightSmoke?: () => { frames: number; resolution: string; bank: number };
}

const auto = (page: Page) => page.getByRole("radio", { name: /Automatikus/ });
const level = (page: Page, name: "1K" | "2K" | "4K") =>
  page.getByRole("radio", { name: new RegExp(`– ${name}`) });
const startButton = (page: Page) =>
  page.getByRole("button", { name: "Repülés indítása" });
const measuring = (page: Page) =>
  page.getByText("A grafikai teljesítmény felmérése…");
const state = (page: Page) =>
  page.evaluate(
    () => (window as unknown as TestWindow).__flightSmoke?.() ?? null,
  );
const setPace = (page: Page, pace: number) =>
  page.evaluate((value) => {
    (window as unknown as TestWindow).__pace = value;
    sessionStorage.setItem("pace", String(value));
  }, pace);

/** Collects the requests for the pictures of the Earth. */
function earthRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/earth(\.png$|\/)/.test(pathname)) requests.push(pathname);
  });
  return requests;
}

/**
 * Opens the game with a clock that only the test moves, so the speed of the software
 * renderer does not matter.
 * Input: milliseconds between two frames (0: no frames) and MAX_TEXTURE_SIZE.
 */
async function openWithClock(page: Page, pace: number, maxTextureSize = 4096) {
  await page.clock.install({ time: 0 });
  await page.addInitScript(
    ([initialPace, textureSize]) => {
      const testWindow = window as unknown as TestWindow;
      testWindow.__pace = Number(sessionStorage.getItem("pace") ?? initialPace);
      window.requestAnimationFrame = (callback) =>
        testWindow.__pace
          ? window.setTimeout(
              () => callback(performance.now()),
              testWindow.__pace,
            )
          : 0;
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
      const original = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (name) {
        return name === this.MAX_TEXTURE_SIZE
          ? textureSize
          : original.call(this, name);
      };
    },
    [pace, maxTextureSize],
  );
  await page.clock.pauseAt(1000);
  await page.goto("/");
}

/** Lets the probe reach its time limit. */
async function finishProbe(page: Page) {
  await expect(measuring(page)).toBeVisible();
  await page.clock.runFor(2100);
  await expect(measuring(page)).toBeHidden();
}

for (const [pace, expected] of [
  [16, "4K"],
  [30, "2K"],
  [50, "1K"],
] as const)
  test(`AC1, AC4: frames of ${pace} ms give ${expected} on the screen`, async ({
    page,
  }) => {
    await openWithClock(page, pace);
    await expect(auto(page)).toBeChecked();
    await expect(startButton(page)).toBeDisabled();
    await finishProbe(page);
    await expect(auto(page)).toBeChecked();
    await expect(auto(page)).toHaveAccessibleName(
      `Automatikus – ajánlott ${expected}`,
    );
    await expect(startButton(page)).toBeEnabled();
  });

test("AC3: nothing of the Earth is requested before the start", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openWithClock(page, 16);
  await finishProbe(page);
  expect(requests).toEqual([]);
  await startButton(page).click();
  await page.clock.resume();
  await expect.poll(() => requests).toEqual(["/earth.png"]);
  await expect.poll(async () => (await state(page))?.resolution).toBe("4k");
});

test("AC7: a limit of 2048 disables 4K and recommends 2K", async ({ page }) => {
  await openWithClock(page, 16, 2048);
  await expect(level(page, "4K")).toBeDisabled();
  await expect(level(page, "4K")).toHaveAccessibleName(/nem támogatott/);
  await expect(level(page, "2K")).toBeEnabled();
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 2K");
});

test("AC8: without 1K support an error replaces the screen", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openWithClock(page, 16, 1023);
  await expect(page.getByRole("alert")).toHaveText(
    "Az eszköz grafikája nem támogatja a játékhoz szükséges legkisebb (1K) felbontást.",
  );
  await page.clock.runFor(2100);
  await expect(startButton(page)).toBeHidden();
  await expect(measuring(page)).toBeHidden();
  expect(requests).toEqual([]);
});

test("AC9: without frames the time limit gives 2K and the game starts", async ({
  page,
}) => {
  await openWithClock(page, 0);
  await expect(measuring(page)).toBeVisible();
  await page.clock.runFor(1900);
  await expect(measuring(page)).toBeVisible();
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 2K");
  for (const name of ["1K", "2K", "4K"] as const)
    await expect(level(page, name)).toBeEnabled();
  await setPace(page, 16);
  await startButton(page).click();
  await page.clock.resume();
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  expect((await state(page))?.resolution).toBe("2k");
});

test("AC10: the result of the probe does not change a manual choice", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await expect(measuring(page)).toBeVisible();
  await level(page, "1K").check();
  await finishProbe(page);
  await expect(level(page, "1K")).toBeChecked();
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 4K");
});

test("AC10: starting during the probe keeps the manual choice", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await expect(measuring(page)).toBeVisible();
  await level(page, "1K").check();
  await startButton(page).click();
  await page.clock.resume();
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  // Well after the time limit of the probe.
  await page.clock.runFor(2500);
  expect((await state(page))?.resolution).toBe("1k");
  await expect(startButton(page)).toBeHidden();
});

test("AC11: the keyboard is enough, and the flight waits for the start", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await finishProbe(page);
  expect((await state(page))?.frames ?? 0).toBe(0);
  await page.keyboard.press("Tab");
  await expect(auto(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(level(page, "1K")).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(startButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.clock.resume();
  await expect(startButton(page)).toBeHidden();
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  await page.keyboard.down("a");
  await expect
    .poll(async () => (await state(page))?.bank ?? 0)
    .toBeGreaterThan(0.2);
  await page.keyboard.up("a");
});

test("AC12: a reload measures again", async ({ page }) => {
  await openWithClock(page, 50);
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 1K");
  await setPace(page, 16);
  await page.reload();
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 4K");
});

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

test("AC1, AC2: the warm-up and the background are not in the samples", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await page.evaluate(async () => {
    const paths = ["/src/earth/graphicsProbe.ts", "/@id/three"];
    const { measureFrameTimes } = (await import(paths[0])) as Probe;
    const THREE = (await import(paths[1])) as typeof import("three");
    let frame: FrameRequestCallback | undefined;
    window.requestAnimationFrame = (callback) => {
      frame = callback;
      return 1;
    };
    let visibility = "visible";
    Object.defineProperty(document, "visibilityState", {
      get: () => visibility,
    });
    Object.defineProperty(document, "hidden", {
      get: () => visibility === "hidden",
    });
    const show = (value: string) => {
      visibility = value;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    let time = 1000;
    /** Draws a frame the given milliseconds after the previous one. */
    const draw = (interval: number) => {
      time += interval;
      const callback = frame;
      frame = undefined;
      callback?.(time);
    };
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(64, 64);
    let triangles = 0;
    const render = renderer.render.bind(renderer);
    renderer.render = (scene, camera) => {
      render(scene, camera);
      triangles = Math.max(triangles, renderer.info.render.triangles);
    };
    const done = measureFrameTimes(renderer, new AbortController().signal);
    draw(0);
    for (let i = 0; i < 5; i++) draw(300);
    for (let i = 0; i < 20; i++) draw(11);
    show("hidden");
    show("visible");
    draw(5000);
    draw(77);
    for (let i = 0; i < 45; i++) draw(12);
    return { samples: await done, triangles };
  });
  expect(result.triangles).toBeGreaterThan(100);
  expect(result.samples).toEqual([
    ...Array<number>(20).fill(11),
    ...Array<number>(40).fill(12),
  ]);
});

for (const ending of ["complete", "timeout", "abort", "error"] as const)
  test(`AC3: the probe frees its scene after ${ending}`, async ({ page }) => {
    await openEmptyPage(page);
    const result = await page.evaluate(async (how) => {
      const paths = ["/src/earth/graphicsProbe.ts", "/@id/three"];
      const { measureFrameTimes } = (await import(paths[0])) as Probe;
      const THREE = (await import(paths[1])) as typeof import("three");
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(64, 64);
      const loaded = performance.getEntriesByType("resource").length;
      const count = () => {
        const { geometries, textures } = renderer.info.memory;
        return { geometries, textures };
      };
      const before = count();
      let during = before;
      let frames = 0;
      const controller = new AbortController();
      const render = renderer.render.bind(renderer);
      renderer.render = (scene, camera) => {
        render(scene, camera);
        during = count();
        frames++;
        if (frames < 3) return;
        if (how === "abort") controller.abort(new Error("stopped"));
        if (how === "error") throw new Error("broken");
      };
      // The frames come quickly, or stop after the third one.
      let time = 0;
      window.requestAnimationFrame = (callback) =>
        how === "timeout" && frames >= 3
          ? 0
          : window.setTimeout(() => callback((time += 10)), 0);
      const start = performance.now();
      const outcome = await measureFrameTimes(renderer, controller.signal).then(
        (samples) => samples.length,
        (cause: Error) => cause.message,
      );
      return {
        ...{ before, during, after: count(), outcome },
        elapsed: performance.now() - start,
        requests: performance.getEntriesByType("resource").length - loaded,
      };
    }, ending);
    expect(result.requests).toBe(0);
    expect(result.during.geometries).toBeGreaterThan(result.before.geometries);
    expect(result.during.textures).toBeGreaterThan(result.before.textures);
    expect(result.after).toEqual(result.before);
    expect(result.outcome).toBe(
      { complete: 60, timeout: 0, abort: "stopped", error: "broken" }[ending],
    );
    if (ending === "timeout") expect(result.elapsed).toBeGreaterThan(1900);
    expect(result.elapsed).toBeLessThan(3000);
  });

test("AC6: the game passes VITE_EARTH_RESOLUTION to the recommendation", async ({
  page,
}) => {
  // Vite puts the variables at the top of every module that uses them.
  await page.route("**/src/main.ts*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      "import.meta.env = {",
      'import.meta.env = {"VITE_EARTH_RESOLUTION": "1k", ',
    );
    await route.fulfill({ response, body });
  });
  await openWithClock(page, 16);
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 1K");
  await expect(level(page, "4K")).toBeEnabled();
});
```

## 2. Támogatott szintek és ajánlás — kész

**Fájlok:** új `src/earth/quality.ts`; módosul a `vitest.config.ts` és a
`docs/COVERAGE.md`.

**Változás:** a modul tartalmazza a spec időkeretét, mintaszámait és határértékeit névvel
ellátott konstansokban, valamint a két döntési függvényt. A konstansok kommentje jelzi,
hogy a KAN-48 méréseiig ideiglenesek. A páros elemszámú medián a két középső elem átlaga,
a 95. percentilis a legközelebbi rang szerinti érték. A modul bekerül a mért modulok
közé, és a `docs/COVERAGE.md` listájába.

**Kritériumok:** AC1, AC4–AC8 döntési része.

**Tesztek:** a `tests/quality.test.ts` AC1, AC4 (két teszt), AC5, AC6 és AC7–AC8 tesztje.
Előtte piros, utána zöld. További egységteszt nem kell, a táblázatos esetek a határokat
is lefedik.

**Ellenőrzés:** `npx vitest run tests/quality.test.ts tests/docs.test.ts`,
`npm run test:coverage`, `npx eslint src tests`, `npx prettier --check src tests docs`.

## 3. WebGL-próba — kész

**Fájl:** új `src/earth/graphicsProbe.ts`.

**Változás:** a játék rendererével ideiglenes jelenetet rajzol: a `RADIUS` sugarú gömböt
a `CAMERA_ALTITUDE` magasságából, a játék látószögével, helyben generált textúrákkal és
`MeshPhongMaterial` anyaggal. A képkockaközt a `requestAnimationFrame` időbélyegeiből
számolja. A bemelegítés, a háttér, az időkorlát és a megszakítás a spec szerint működik.
Az időkorlát külön időzítő, mert képkocka nélkül is le kell járnia. Minden kimenet
ugyanazon a takarításon megy át: időzítő, képkockakérés, eseményfigyelők, geometria,
anyag, textúrák.

**Kritériumok:** AC1, AC2, AC3.

**Tesztek:** az `e2e/loading.e2e.ts` „AC1, AC2: the warm-up and the background…” tesztje
és a négy „AC3: the probe frees its scene after…” teszt. Előtte piros, utána zöld.

**Ellenőrzés:** `npx playwright test e2e/loading.e2e.ts -g "warm-up|frees its scene"`,
`npm run typecheck`, `npx eslint src`, `npx prettier --check src`.

## 4. Választó és bekötés az indulásba (magas kockázat) — kész

**Fájlok:** új `src/qualityScreen.ts`; módosul az `index.html`, a `src/style.css` és a
`src/main.ts`.

**Változás:**

- `index.html`: alapból rejtett űrlap címmel, `role="status"` állapotsorral, négy
  rádiógombbal és az indítógombbal. Az `#error` elem előtt áll, így a hiba takarja.
- `src/style.css`: teljes képernyős, átlátszatlan felület, látható fókuszjelzéssel. Kis
  képernyőn görgethető.
- `src/qualityScreen.ts`: megjeleníti az űrlapot, letiltja és megindokolja a nem
  támogatott szinteket, beírja az ajánlást, kezeli az indítógomb állapotát, és az
  elküldéskor érvényes szintet adja vissza. Indítás után késői eredmény nem módosít
  semmit.
- `src/main.ts`: a jelenet létrehozása és az `earth.png` betöltése közé kerül a
  `MAX_TEXTURE_SIZE` vizsgálata, a próba és a választó. Az átméretezés kezelése ezek elé
  kerül. A böngésző jelzéseit és a `VITE_EARTH_RESOLUTION` értékét a `start()` olvassa
  ki, a változót egyenként, nem a teljes `import.meta.env` objektumot átadva. Hibás
  értéknél a hiba már a választó előtt megjelenik. A próba hibája a konzolra kerül, és
  üres mintalistának számít. Indításkor és elveszett WebGL-környezetnél a próba
  megszakad. A `__flightSmoke()` megkapja a `resolution` mezőt.

**Kritériumok:** AC1, AC3, AC4, AC6–AC12.

**Tesztek:** az `e2e/loading.e2e.ts` összes többi tesztje és a négy átállított meglévő
tesztfájl. Előtte piros, utána zöld.

**Ellenőrzés:** `npm run test:smoke`, `npm run build`, `npm run lint`,
`npx prettier --check src index.html e2e`, majd `graphify update .`. Emellett kézi
ellenőrzés képernyőképpel asztali és 390 × 700 képpontos nézetben.

## 5. Dokumentáció és záró ellenőrzés — kész

**Fájlok:** új `docs/graphics-quality.md`; módosul a `docs/architecture.md`, a
`docs/browser-tests.md` és a `README.md`.

**Változás (angolul):**

- `docs/graphics-quality.md`: a fájlok szerepe, a mérés menete, a konstansok és a
  döntési táblák, a választó, a hibák, a `VITE_EARTH_RESOLUTION`, a küszöbök módosítása a
  KAN-48 mérései alapján, és a `MeshStandardMaterial` tiltásának oka. Jelzi, hogy a
  választott szintnek még nincs látható hatása.
- `docs/architecture.md`: a három új modul, az indulás új sorrendje és az új hibaeset.
- `docs/browser-tests.md`: a két új fájl, a `startGame()` használata, a `resolution`
  mező és a `page.clock` alapú időkezelés.
- `README.md`: hivatkozás az új dokumentumra.

**Kritérium:** AC13.

**Tesztek:** a `tests/quality.test.ts` AC13 tesztje előtte piros, utána zöld. A
`tests/docs.test.ts` tesztjei zöldek maradnak vagy azzá válnak.

**Ellenőrzés:** `npx vitest run tests/quality.test.ts tests/docs.test.ts`,
`npm run test:coverage`, `npm run lint`, `npm run format:check`, `npm run typecheck`,
`graphify update .`. A végén kritériumonkénti lista készül a tesztekkel és a tényleges
eredményekkel.

## Lefedettség

| Kritérium | Feladat | Teszt                                                                                                                                          |
| --------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1       | 2, 3, 4 | `quality.test.ts` „AC1: the recommendation uses…”; `loading.e2e.ts` „AC1, AC2: the warm-up…”, „AC1, AC4: frames of…”                           |
| AC2       | 3       | `loading.e2e.ts` „AC1, AC2: the warm-up and the background…”                                                                                   |
| AC3       | 3, 4    | `loading.e2e.ts` „AC3: nothing of the Earth…”, „AC3: the probe frees its scene after…” (4 eset)                                                |
| AC4       | 2, 4    | `quality.test.ts` „AC4: smooth, medium, slow…”, „AC4: 4K needs a window…”; `loading.e2e.ts` „AC1, AC4: frames of…” (3 eset)                    |
| AC5       | 2       | `quality.test.ts` „AC5: missing signals…”                                                                                                      |
| AC6       | 2, 4    | `quality.test.ts` „AC6: the lower of…”; `loading.e2e.ts` „AC6: the game passes VITE_EARTH_RESOLUTION…”                                         |
| AC7       | 2, 4    | `quality.test.ts` „AC7, AC8: MAX_TEXTURE_SIZE…”; `loading.e2e.ts` „AC7: a limit of 2048…”                                                      |
| AC8       | 2, 4    | `quality.test.ts` „AC7, AC8: MAX_TEXTURE_SIZE…”; `loading.e2e.ts` „AC8: without 1K support…”                                                   |
| AC9       | 3, 4    | `loading.e2e.ts` „AC9: without frames…”                                                                                                        |
| AC10      | 4       | `loading.e2e.ts` „AC10: the result of the probe…”, „AC10: starting during the probe…”                                                          |
| AC11      | 4       | `loading.e2e.ts` „AC11: the keyboard is enough…”                                                                                               |
| AC12      | 4       | `loading.e2e.ts` „AC12: a reload measures again”                                                                                               |
| AC13      | 1, 2, 5 | `quality.test.ts` „AC13: the graphics quality document…”; `docs.test.ts`; a teljes böngészős tesztkészlet; `lint`, `typecheck`, `format:check` |

## Graphify queries

- 1. feladat: `graphify query "playwright e2e smoke flightSmoke game page goto test"`,
     `graphify explain "smoke.e2e.ts"`
- 2. feladat: `graphify explain "EarthResolution"`,
     `graphify query "earth resolution quality recommendation auto MAX_TEXTURE_SIZE"`
- 3. feladat: `graphify explain "CAMERA_ALTITUDE"`, `graphify path "main.ts" "scale.ts"`
- 4. feladat: `graphify explain "src_main_start"`, `graphify explain "showError()"`
- 5. feladat: `graphify query "architecture startup errors smoke mode browser tests"`
