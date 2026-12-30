Spec: plan/spec/KAN-52/spec.md
Execution: inline

# KAN-52 megvalósítás: minőség igazítása a képkockaidőkhöz

A fejlesztő kérésére mindenhol az ajánlott megoldás került be, a jóváhagyási lépések kimaradtak.

## Hatáselemzés (graphify)

- `src/main.ts`, `start()` és `selectResolution()`: **magas kockázat**, god node. A mód eddig elveszett az induláskor.
- `src/earth/quality.ts`, `recommendResolution()`: a `main.ts` és a mérőoldal hívja; a viselkedése nem változhat, ezt a
  `quality.test.ts` őrzi.
- `src/qualityScreen.ts`, `chooseResolution()`: csak a `selectResolution()` hívja; a visszatérési értéke bővül.
- `src/qualityPanel.ts`, `createQualityPanel()`: csak a `start()` hívja.
- `src/earth/qualitySwitch.ts`, `src/earth/assets.ts`, `src/earth/material.ts`: **nem változnak**, a KAN-51 cseréje elég.
- Az `auto` módban induló régi böngészős tesztek (`loading.e2e.ts`, `startup-report.e2e.ts`, `flight-report.e2e.ts`)
  mostantól válthatnak szintet; ezeket is futtatni kell.

## Szabályok

- Előbb a teszt, utána a kód. Kódmódosítás után `graphify update .`. Az új kódhoz angol komment kell, a `docs/` és a
  játékos szövegei angolok. Commit csak kérésre. Playwright egyszerre egy példányban.

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `tests/adaptive-quality.test.ts`, `e2e/adaptive-quality.e2e.ts`; bővül `tests/benchmark-results.test.ts`,
`tests/docs.test.ts`, `e2e/flight-report.e2e.ts`.

**Piros:** hiányzik az `adaptiveQuality.ts`, a képernyő eleme, a mérőoldal része és a dokumentáció. **Zöld:** az 5.
feladat végén.

`tests/adaptive-quality.test.ts`:

```ts
// The decisions of the automatic mode during the flight, with simulated frame times. The
// screen and the real download are checked by e2e/adaptive-quality.e2e.ts.
// See docs/graphics-quality.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, vi } from "vitest";
import { Texture } from "three";
import {
  COOLDOWN_MS,
  createAdaptiveQuality,
  FAST_WINDOWS,
  LONGEST_FRAME_MS,
  rateWindow,
  SETTLE_MS,
  SLOW_WINDOWS,
  WINDOW_MS,
  type QualityNotice,
} from "../src/earth/adaptiveQuality.ts";
import { EarthAssetError, type EarthResolution } from "../src/earth/assets.ts";
import { createEarthMaterial } from "../src/earth/material.ts";
import {
  highestRecommended,
  SLOW_MEDIAN,
  SMOOTH_MEDIAN,
  SMOOTH_PERCENTILE,
} from "../src/earth/quality.ts";
import { createQualitySwitch } from "../src/earth/qualitySwitch.ts";

const SLOW = 100;
const FAST = 16.7;

/** Creates an automatic flight. Every download succeeds at once unless `load` says otherwise. */
function fly(
  resolution: EarthResolution,
  highest: EarthResolution = "4k",
  load: (level: EarthResolution) => Promise<void> = async () => {},
) {
  const sets: { dispose: ReturnType<typeof vi.fn> }[] = [];
  const newMaps = () => {
    const [land, ocean, surface, lakes] = Array.from(
      { length: 4 },
      () => new Texture(),
    );
    const maps = { land, ocean, surface, lakes, dispose: vi.fn() };
    sets.push(maps);
    return maps;
  };
  const maps = newMaps();
  const downloads: EarthResolution[] = [];
  const quality = createQualitySwitch({
    ...{ material: createEarthMaterial(maps, 1), maps, resolution },
    anisotropy: 1,
    upload: async () => {},
    signal: new AbortController().signal,
    load: async (level) => {
      downloads.push(level);
      await load(level);
      return newMaps();
    },
  });
  const notices: (QualityNotice | undefined)[] = [];
  const automatic = createAdaptiveQuality({
    quality,
    highest: () => highest,
    onNotice: (notice) => notices.push(notice),
  });
  /** Adds equal frames for the given time. A pause between them lets a download finish. */
  const run = async (frameMs: number, ms: number) => {
    for (let time = 0; time < ms; time += frameMs) {
      automatic.addFrame(frameMs);
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { automatic, quality, downloads, notices, run, sets };
}
type Flight = ReturnType<typeof fly>;
const slowdown = SLOW_WINDOWS * WINDOW_MS;
const stable = FAST_WINDOWS * WINDOW_MS + 100;
/** Passes the time after the start in which nothing is measured. */
const settle = ({ run }: Flight) => run(SLOW, SETTLE_MS);

test("AC1: the documented values are those of the code", () => {
  const baseline = readFileSync("docs/performance-baseline.md", "utf8");
  const section = baseline.split("## Adaptive quality\n")[1].split("\n## ")[0];
  for (const [name, value] of Object.entries({
    ...{ SLOW_MEDIAN, SMOOTH_MEDIAN, SMOOTH_PERCENTILE, WINDOW_MS },
    ...{ SLOW_WINDOWS, FAST_WINDOWS, SETTLE_MS, COOLDOWN_MS, LONGEST_FRAME_MS },
  }))
    assert.match(section, new RegExp(`\\| \`${name}\` +\\| ${value} `), name);
  // The results that the values come from, with and without the water.
  assert.match(section, /\| on +\|/);
  assert.match(section, /\| off +\|/);
});

test("AC1: a window is rated by its median and its 95th percentile", () => {
  const frames = (count: number, ms: number) => Array<number>(count).fill(ms);
  assert.equal(rateWindow(frames(100, 40.1)), "slow");
  assert.equal(rateWindow(frames(100, 40)), "normal");
  assert.equal(rateWindow([...frames(95, 20), ...frames(5, 34)]), "fast");
  assert.equal(rateWindow(frames(100, 20.1)), "normal");
  assert.equal(rateWindow([...frames(94, 16.7), ...frames(6, 35)]), "normal");
});

test("AC2: a long slowdown lowers the quality by one level", async () => {
  const flight = fly("4k");
  await settle(flight);
  await flight.run(SLOW, slowdown - SLOW);
  assert.deepEqual(flight.downloads, []);
  await flight.run(SLOW, SLOW);
  assert.deepEqual(flight.downloads, ["2k"]);
  assert.equal(flight.quality.resolution, "2k");
  assert.deepEqual(flight.notices.at(-1), { kind: "lowered", level: "2k" });
});

test("AC2: 1K is not lowered", async () => {
  const flight = fly("1k");
  await flight.run(SLOW, 5 * 60_000);
  assert.deepEqual(flight.downloads, []);
  assert.deepEqual(flight.notices, []);
});

test("AC3: a stable flight offers the next level, and only the player starts it", async () => {
  const flight = fly("1k");
  await settle(flight);
  await flight.run(FAST, stable - WINDOW_MS);
  assert.deepEqual(flight.notices, []);
  await flight.run(FAST, WINDOW_MS);
  assert.deepEqual(flight.notices, [{ kind: "offer", level: "2k" }]);
  await flight.run(FAST, 2 * stable);
  assert.equal(flight.notices.length, 1);
  assert.deepEqual(flight.downloads, []);

  await flight.automatic.accept();
  assert.deepEqual(flight.downloads, ["2k"]);
  assert.equal(flight.quality.resolution, "2k");
  assert.equal(flight.notices.at(-1), undefined);
  await flight.run(FAST, COOLDOWN_MS + stable);
  assert.deepEqual(flight.notices.at(-1), { kind: "offer", level: "4k" });
});

test("AC3: nothing is offered above the limit of the device or after a refusal", async () => {
  const phone = fly("2k", "2k");
  await phone.run(FAST, SETTLE_MS + 3 * stable);
  assert.deepEqual(phone.notices, []);

  const flight = fly("1k");
  await flight.run(FAST, SETTLE_MS + stable);
  flight.automatic.decline();
  assert.equal(flight.notices.at(-1), undefined);
  const { length } = flight.notices;
  await flight.run(FAST, 3 * stable);
  assert.equal(flight.notices.length, length);
  // Without an offer there is nothing to accept.
  await flight.automatic.accept();
  assert.deepEqual(flight.downloads, []);
});

test("AC3: the limit of the automatic mode follows the signals of the device", () => {
  const desktop = { maxTextureSize: 8192, shorterSide: 1080 };
  assert.equal(highestRecommended(desktop), "4k");
  assert.equal(highestRecommended({ ...desktop, saveData: true }), "2k");
  assert.equal(highestRecommended({ ...desktop, shorterSide: 390 }), "2k");
  assert.equal(highestRecommended({ ...desktop, maxTextureSize: 1024 }), "1k");
  assert.equal(
    highestRecommended({ ...desktop, maxTextureSize: 512 }),
    undefined,
  );
});

test("AC3: an offer disappears when the flight becomes slow", async () => {
  const flight = fly("1k");
  await flight.run(FAST, SETTLE_MS + stable);
  await flight.run(SLOW, slowdown + WINDOW_MS);
  assert.deepEqual(flight.notices, [{ kind: "offer", level: "2k" }, undefined]);
  assert.deepEqual(flight.downloads, []);
});

test("AC4: short stops change nothing", async () => {
  const flight = fly("4k");
  await settle(flight);
  // One very long frame again and again, then a slow part shorter than the limit.
  for (let i = 0; i < 20; i++) {
    flight.automatic.addFrame(60_000);
    await flight.run(FAST, WINDOW_MS);
  }
  await flight.run(SLOW, slowdown - WINDOW_MS);
  await flight.run(FAST, 2 * WINDOW_MS);
  await flight.run(SLOW, slowdown - WINDOW_MS);
  await flight.run(FAST, 2 * WINDOW_MS);
  assert.deepEqual(flight.downloads, []);
});

test("AC4: the background starts the observation again", async () => {
  const flight = fly("4k");
  await settle(flight);
  for (let i = 0; i < 10; i++) {
    await flight.run(SLOW, slowdown - SLOW);
    flight.automatic.interrupt();
  }
  assert.deepEqual(flight.downloads, []);
});

test("AC4: a new signal waits until the end of the cooldown", async () => {
  const flight = fly("4k");
  await settle(flight);
  await flight.run(SLOW, slowdown);
  assert.deepEqual(flight.downloads, ["2k"]);
  // The background does not make the cooldown shorter.
  await flight.run(SLOW, COOLDOWN_MS / 2);
  flight.automatic.interrupt();
  await flight.run(SLOW, COOLDOWN_MS / 2 + slowdown - SLOW);
  assert.deepEqual(flight.downloads, ["2k"]);
  await flight.run(SLOW, 2 * SLOW);
  assert.deepEqual(flight.downloads, ["2k", "1k"]);
});

test("AC4: frames during a download are not samples", async () => {
  let finish = () => {};
  const flight = fly(
    "4k",
    "4k",
    () => new Promise((resolve) => (finish = resolve)),
  );
  await settle(flight);
  await flight.run(SLOW, 10 * slowdown + COOLDOWN_MS);
  assert.deepEqual(flight.downloads, ["2k"]);
  finish();
  await flight.run(SLOW, COOLDOWN_MS);
  assert.deepEqual(flight.downloads, ["2k"]);
});

test("AC5: the manual mode ends every decision", async () => {
  const flight = fly("2k");
  await flight.run(FAST, SETTLE_MS + stable);
  flight.automatic.stop();
  assert.equal(flight.automatic.active, false);
  assert.equal(flight.notices.at(-1), undefined);
  const { length } = flight.notices;
  await flight.run(SLOW, 10 * slowdown + COOLDOWN_MS);
  await flight.run(FAST, 3 * stable);
  await flight.automatic.accept();
  assert.deepEqual(flight.downloads, []);
  assert.equal(flight.notices.length, length);
});

test("AC5: a level chosen by hand stops the automatic download", async () => {
  const flight = fly("4k", "4k", (level) =>
    level === "2k" ? new Promise(() => {}) : Promise.resolve(),
  );
  await settle(flight);
  await flight.run(SLOW, slowdown);
  flight.automatic.stop();
  const { length } = flight.notices;
  assert.equal(await flight.quality.change("1k"), "changed");
  assert.equal(flight.quality.resolution, "1k");
  assert.equal(flight.notices.length, length);
});

test("AC6: every replaced set is freed after repeated changes", async () => {
  const flight = fly("1k");
  await settle(flight);
  for (let i = 0; i < 5; i++) {
    await flight.run(FAST, COOLDOWN_MS + stable);
    await flight.automatic.accept();
    assert.equal(flight.quality.resolution, "2k");
    await flight.run(SLOW, COOLDOWN_MS + slowdown);
    assert.equal(flight.quality.resolution, "1k");
  }
  assert.equal(flight.sets.length, 11);
  const freed = flight.sets.map(({ dispose }) => dispose.mock.calls.length);
  assert.deepEqual(freed, [...Array<number>(10).fill(1), 0]);
});

test("AC8: after a failure the old level stays until the end of the cooldown", async () => {
  const flight = fly("4k", "4k", async () => {
    throw new Error("lakes.png");
  });
  await settle(flight);
  await flight.run(SLOW, slowdown);
  assert.equal(flight.quality.resolution, "4k");
  const failure = flight.notices.at(-1);
  assert.ok(failure?.kind === "failed" && !failure.accepted);
  assert.match(String(failure.cause), /lakes\.png/);
  await flight.run(SLOW, COOLDOWN_MS + slowdown - SLOW);
  assert.deepEqual(flight.downloads, ["2k"]);
  await flight.run(SLOW, 2 * SLOW);
  assert.deepEqual(flight.downloads, ["2k", "2k"]);
});

test("AC8: the wait asked by the server is kept", async () => {
  const busy = new EarthAssetError("lakes.png", 429, "busy", {
    retryAfter: 90,
  });
  const flight = fly("1k", "4k", async () => {
    throw busy;
  });
  await flight.run(FAST, SETTLE_MS + stable);
  await flight.automatic.accept();
  const failure = flight.notices.at(-1);
  assert.ok(failure?.kind === "failed" && failure.accepted);
  await flight.run(FAST, 90_000 + stable - WINDOW_MS);
  assert.equal(flight.notices.at(-1), failure);
  await flight.run(FAST, WINDOW_MS);
  assert.deepEqual(flight.notices.at(-1), { kind: "offer", level: "2k" });
});
```

`e2e/adaptive-quality.e2e.ts`:

```ts
// The automatic quality during the flight (KAN-52): the lowering, the offer and what must not
// start a download. The rules are tested in tests/adaptive-quality.test.ts, the numbers of the
// graphics card in flight-report.e2e.ts. See docs/graphics-quality.md.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 320, height: 240 } });

interface GameState {
  frames: number;
  globe: string;
  automatic: boolean;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => GameState }
      ).__flightSmoke?.() ?? null,
  );
const globe = async (page: Page) => (await state(page))?.globe;
const text = (page: Page) => page.locator("#quality-notice-text");
const accept = (page: Page) => page.locator("#quality-accept");
const decline = (page: Page) => page.getByRole("button", { name: "Not now" });
const maps = (name: string) =>
  ["lakes.png", "land.webp", "ocean.webp", "surface.png"].map(
    (file) => `/earth/v1.3.0/${name}/${file}`,
  );

/**
 * Starts the flight with a saved mode. Every frame seems to take __pace milliseconds, however fast it is drawn; the
 * probe recommends 2K for 25 ms.
 * Returns the requests of the package, without those of the start.
 */
async function fly(page: Page, mode: string) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/")) requests.push(pathname);
  });
  await page.addInitScript((saved) => {
    localStorage.setItem("earth-quality", saved);
    // A strong computer, wherever the test runs.
    for (const [name, value] of Object.entries({
      ...{ hardwareConcurrency: 8, deviceMemory: 8, connection: undefined },
    }))
      Object.defineProperty(navigator, name, { value });
    const game = window as unknown as { __pace: number };
    game.__pace = 25;
    let now = 0;
    let drawn = 0;
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      request((time) => {
        // Every callback of the same frame gets the same time.
        if (time !== drawn) now += game.__pace;
        drawn = time;
        callback(now);
      });
  }, mode);
  await page.goto("/");
  await expect(page.locator("#speed")).toBeVisible();
  await expect.poll(() => requests.length).toBe(10);
  requests.length = 0;
  return requests;
}
/** Changes the apparent length of the frames. */
const pace = (page: Page, ms: number) =>
  page.evaluate((value) => Object.assign(window, { __pace: value }), ms);
/** Waits until the game has drawn more pictures. */
async function draw(page: Page, count: number) {
  const { frames } = (await state(page))!;
  await expect
    .poll(async () => (await state(page))!.frames, { timeout: 170_000 })
    .toBeGreaterThan(frames + count);
}
/** Gives the decision equal frame times without drawing them. */
const feed = (page: Page, ms: number, count: number) =>
  page.evaluate(
    ([frameMs, times]) => {
      const { __addFrame } = window as unknown as {
        __addFrame: (ms: number) => void;
      };
      for (let i = 0; i < times; i++) __addFrame(frameMs);
    },
    [ms, count],
  );
/** The settling time, then the stable flight that an offer needs. */
const offer = (page: Page) => feed(page, 16, 2600);
/** 4K is offered only in a window whose shorter side is at least 600 pixels. */
const enlarge = (page: Page) =>
  page.setViewportSize({ width: 600, height: 600 });

test("AC2, AC4, AC7: a slow flight gets the lower level, but not the background", async ({
  page,
}) => {
  test.slow();
  const requests = await fly(page, "auto");
  expect(await state(page)).toMatchObject({ globe: "2k", automatic: true });
  // Ten minutes in the background are one long frame.
  await page.evaluate(() => {
    const game = window as unknown as { __pace: number };
    game.__pace = 600_000;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await draw(page, 1);
  await pace(page, 25);
  await draw(page, 3);
  expect(requests).toEqual([]);

  // 5 seconds to settle and 10 seconds of slow flight.
  await pace(page, 250);
  await expect.poll(() => globe(page), { timeout: 170_000 }).toBe("1k");
  expect(requests.sort()).toEqual(maps("1k"));
  await expect(text(page)).toHaveText(
    "Quality lowered to 1K for a smoother flight.",
  );
  await expect(accept(page)).toBeHidden();
  // The saved mode is still the automatic one.
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({
    "earth-quality": "auto",
  });
  await page.getByRole("button", { name: "Change quality" }).click();
  await expect(
    page.locator("#quality-panel [aria-current=true]"),
  ).toContainText("1K");
  // The message leaves by itself.
  await expect(text(page)).toHaveText("");
});

test("AC3: the player accepts or refuses the offered level", async ({
  page,
}) => {
  const requests = await fly(page, "auto");
  await offer(page);
  await expect(text(page)).toHaveText("");
  await enlarge(page);
  await offer(page);
  await expect(text(page)).toHaveText(
    "The flight is smooth. Switch to 4K (3.85 MiB)?",
  );
  expect(requests).toEqual([]);
  await accept(page).click();
  await expect.poll(() => globe(page)).toBe("4k");
  expect(requests.sort()).toEqual(maps("4k"));
  await expect(text(page)).toHaveText("");
  expect(await state(page)).toMatchObject({ automatic: true });

  await page.reload();
  await expect.poll(() => state(page)).not.toBeNull();
  await expect(page.locator("#speed")).toBeVisible();
  await offer(page);
  // It can be reached with the keyboard.
  await decline(page).focus();
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText("");
  await expect(accept(page)).toBeHidden();
  await offer(page);
  await expect(text(page)).toHaveText("");
  expect(await globe(page)).toBe("2k");
});

test("AC5: the same frames change nothing in the manual mode", async ({
  page,
}) => {
  const requests = await fly(page, "2k");
  expect(await state(page)).toMatchObject({ globe: "2k", automatic: false });
  await feed(page, 100, 1000);
  await offer(page);
  await draw(page, 3);
  expect(requests).toEqual([]);
  await expect(text(page)).toHaveText("");
});

test("AC5: choosing a level in the panel ends the automatic mode", async ({
  page,
}) => {
  const requests = await fly(page, "auto");
  await page.getByRole("button", { name: "Change quality" }).click();
  // Also the visible level.
  await page
    .locator("#quality-panel")
    .getByRole("button", { name: "2K" })
    .click();
  expect(await state(page)).toMatchObject({ automatic: false });
  await feed(page, 100, 1000);
  await draw(page, 3);
  expect(requests).toEqual([]);
});

test("AC8: a failed download keeps the flight and is not repeated at once", async ({
  page,
}) => {
  await page.route(/\/4k\/lakes\.png/, (route) =>
    route.fulfill({ status: 500 }),
  );
  await page.route(/\/1k\/lakes\.png/, (route) =>
    route.fulfill({ status: 500 }),
  );
  const requests = await fly(page, "auto");
  await feed(page, 100, 150);
  await expect.poll(() => requests.length).toBe(4);
  await draw(page, 3);
  // A lowering that nobody asked for fails silently.
  await expect(text(page)).toHaveText("");
  // Two thirds of the cooldown.
  await feed(page, 100, 200);
  await draw(page, 3);
  expect(requests.sort()).toEqual(maps("1k"));
  expect(await globe(page)).toBe("2k");

  await enlarge(page);
  await feed(page, 100, 100);
  await offer(page);
  await accept(page).click();
  await expect(text(page)).toHaveText(
    "4K could not be loaded. The flight goes on in 2K.",
  );
  await draw(page, 3);
  expect(await globe(page)).toBe("2k");
  await expect(page.locator("#error")).toBeHidden();
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
  [568, 232],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC7: the offer fits and covers no control", async ({ page }) => {
      // A phone gets no offer of 4K, so it starts in 2K and is lowered first.
      await fly(page, "auto");
      await feed(page, 100, 150);
      await expect.poll(() => globe(page)).toBe("1k");
      await feed(page, 100, 310);
      await offer(page);
      await expect(text(page)).toContainText("Switch to 2K (1.20 MiB)?");
      const box = (await page.locator("#quality-notice").boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const button of [accept(page), decline(page)])
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      for (const selector of [
        ...["#joystick", "#action-buttons", "#compass", "#speed"],
        ...["#change-quality", "#destination-open"],
      ]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart =
          box.x + box.width <= other.x ||
          other.x + other.width <= box.x ||
          box.y + box.height <= other.y ||
          other.y + other.height <= box.y;
        expect(apart, selector).toBe(true);
      }
      await accept(page).tap();
      await expect.poll(() => globe(page)).toBe("2k");
    });
  });
```

A bővített tesztek:

```diff
diff --git a/e2e/flight-report.e2e.ts b/e2e/flight-report.e2e.ts
index 3686895..67278b5 100644
--- a/e2e/flight-report.e2e.ts
+++ b/e2e/flight-report.e2e.ts
@@ -222,4 +222,26 @@ test.describe("KAN-48 in benchmark mode", () => {
     // Every flight loads them, so only the drawing differs.
     expect(requests).toHaveLength(4);
   });
+
+  test("KAN-52 AC6: the adaptive run lists the windows and frees every replaced map", async ({
+    page,
+  }) => {
+    const before = server.output().length;
+    await page.goto(
+      `${server.url}/e2e/benchmark/?suite=adaptive&seconds=6&warmup=1&repeats=2&rest=1`,
+    );
+    const text = () => server.output().slice(before);
+    await expect
+      .poll(text, { timeout: 170_000 })
+      .toContain("End of the benchmark");
+    expect(text()).not.toContain("Benchmark failed");
+    for (const level of ["1K", "4K"])
+      for (const water of ["on", "off"])
+        expect(text()).toMatch(
+          new RegExp(`\\| ${level} \\| ${water} \\| [1-9]\\d* \\| [\\d.]+–`),
+        );
+    for (const change of ["1K → 2K", "2K → 4K", "4K → 2K", "2K → 1K"])
+      expect(text()).toContain(`| ${change} | 2 |`);
+    expect(text()).toMatch(/\| 8 \| (\d+ \/ \d+) \| \1 \| yes \|/);
+  });
 });
diff --git a/tests/benchmark-results.test.ts b/tests/benchmark-results.test.ts
index d4c0e27..b31e932 100644
--- a/tests/benchmark-results.test.ts
+++ b/tests/benchmark-results.test.ts
@@ -98,6 +98,40 @@ test("KAN-50 AC4: the flights with and without the rivers are compared", () => {
     assert.ok(text.includes(row), `${row} in\n${text}`);
 });

+test("KAN-52 AC6: the windows of the frame times and the repeated changes are listed", () => {
+  assert.doesNotMatch(formatBenchmark(result), /Windows|Longest frame/);
+  const text = formatBenchmark({
+    ...result,
+    windows: [
+      {
+        ...{ level: "4k", water: true, count: 11, slow: 0, fast: 10 },
+        ...{ medianMs: [16.6, 17.5], p95Ms: [16.7, 21], longestMs: 67 },
+      },
+      {
+        ...{ level: "4k", water: false, count: 11, slow: 0, fast: 11 },
+        ...{ medianMs: [16.6, 16.7], p95Ms: [16.7, 16.8], longestMs: 17 },
+      },
+    ],
+    changes: {
+      ...{ before: counts, after: { ...counts, textures: 21 } },
+      list: [
+        { from: "1k", to: "2k", ms: 91, longestMs: 16.7, settledMs: 0 },
+        { from: "1k", to: "2k", ms: 147, longestMs: 33.4, settledMs: 120 },
+        { from: "2k", to: "1k", ms: 68, longestMs: 16.6, settledMs: 0 },
+      ],
+    },
+  });
+  for (const row of [
+    "| Level | Water | Windows | Median ms | P95 ms | Longest frame ms | Slow | Fast |",
+    "| 4K | on | 11 | 16.6–17.5 | 16.7–21.0 | 67 | 0 | 10 |",
+    "| 4K | off | 11 | 16.6–16.7 | 16.7–16.8 | 17 | 0 | 11 |",
+    "| 1K → 2K | 2 | 119 | 147 | 33 | 120 |",
+    "| 2K → 1K | 1 | 68 | 68 | 17 | 0 |",
+    "| 3 | 20 / 50 | 21 / 50 | NO |",
+  ])
+    assert.ok(text.includes(row), `${row} in\n${text}`);
+});
+
 test("KAN-48: control characters and table borders of a page are removed", () => {
   const text = formatBenchmark({
     ...result,
diff --git a/tests/docs.test.ts b/tests/docs.test.ts
index 5fcca47..cffa14d 100644
--- a/tests/docs.test.ts
+++ b/tests/docs.test.ts
@@ -217,6 +217,29 @@ test("KAN-51 AC11: the change of the quality during the flight is documented", (
     assert.ok(architecture.includes(file), file);
 });

+test("KAN-52 AC9: the automatic quality is documented", () => {
+  const quality = read("docs/graphics-quality.md");
+  for (const topic of [
+    ...["## The automatic mode during the flight", "src/automaticQuality.ts"],
+    ...["src/earth/adaptiveQuality.ts", "createAdaptiveQuality()", "median"],
+    ...[
+      "COOLDOWN_MS",
+      "SETTLE_MS",
+      "Not now",
+      "background",
+      "highestRecommended(",
+    ],
+    ...["performance-baseline.md#adaptive-quality"],
+  ])
+    assert.ok(quality.includes(topic), topic);
+  assert.doesNotMatch(quality, /nothing measures the flight/);
+  const architecture = read("docs/architecture.md");
+  for (const file of ["automaticQuality.ts", "earth/adaptiveQuality.ts"])
+    assert.ok(architecture.includes(`src/${file}`), file);
+  assert.ok(read("docs/performance.md").includes("suite=adaptive"));
+  assert.ok(read("docs/browser-tests.md").includes("adaptive-quality.e2e.ts"));
+});
+
 test("KAN-40 AC8: the moving water is documented", () => {
   const ocean = read("docs/ocean.md");
   for (const topic of [
```

### 2. Evaluate frame-time windows (AC1, AC2, AC3, AC4) — kész

**Fájlok:** új `src/earth/adaptiveQuality.ts`; `src/earth/quality.ts`, `tests/quality.test.ts`, `vitest.config.ts`,
`docs/COVERAGE.md`.

- A medián és a 95. percentilis számítása és a határok közösek a `quality.ts` próbájával.
- Az eszköz jelei szerinti legmagasabb szint külön függvény; a `recommendResolution()` is ezt használja.
- Egységteszt: `KAN-52: the neighbours of the levels` – 2K alatt 1K, felett 4K; 1K alatt és 4K felett semmi.

**Ellenőrzés:** `npx vitest run tests/adaptive-quality.test.ts tests/quality.test.ts`

### 3. Test quality change cooldowns (AC4, AC5, AC6, AC8) — kész

**Fájlok:** `src/earth/adaptiveQuality.ts`.

- Várakozás induláskor és minden váltás után, siker és hiba után is; csak a kapott képkockaidő csökkenti.
- Elfogadás, elutasítás, leállítás.

**Ellenőrzés:** `npx vitest run tests/adaptive-quality.test.ts tests/quality-switch.test.ts`

### 4. A játék és a képernyő (AC2, AC3, AC5, AC7, AC8) — magas kockázat: `start()` — kész

**Fájlok:** új `src/automaticQuality.ts`; `src/main.ts`, `src/qualityPanel.ts`, `src/qualityScreen.ts`, `index.html`,
`src/style.css`.

**Ellenőrzés:** `npx playwright test e2e/adaptive-quality.e2e.ts e2e/quality-switch.e2e.ts e2e/loading.e2e.ts
e2e/startup-report.e2e.ts e2e/mobile-controls.e2e.ts`

### 5. Mérés és dokumentáció (AC1, AC6, AC9) — kész

**Fájlok:** `e2e/benchmark/main.ts`, `e2e/benchmark/results.ts`; `docs/performance-baseline.md`, `docs/performance.md`,
`docs/graphics-quality.md`, `docs/architecture.md`, `docs/browser-tests.md`.

- `suite=adaptive`: 1K és 4K, vízzel és víz nélkül, az ablakok a játék függvényével értékelve; utána ismételt
  1K → 2K → 4K → 2K → 1K kör, a kör előtti és utáni erőforrásszámmal.
- A mérés lefut az elérhető eszközökön, és az eredmény az állandókkal együtt a dokumentációba kerül.

**Ellenőrzés:** `npx vitest run tests/docs.test.ts tests/benchmark-results.test.ts`, `npx playwright test
e2e/flight-report.e2e.ts`

## Lefedettség

| AC  | Feladat | Teszt                                                                                            |
| --- | ------- | ------------------------------------------------------------------------------------------------ |
| AC1 | 2, 5    | `adaptive-quality.test.ts` AC1 (két teszt)                                                       |
| AC2 | 2, 4    | `adaptive-quality.test.ts` AC2 (két teszt); `adaptive-quality.e2e.ts` AC2, AC4, AC7              |
| AC3 | 2, 4    | `adaptive-quality.test.ts` AC3 (négy teszt); `adaptive-quality.e2e.ts` AC3                       |
| AC4 | 2, 3    | `adaptive-quality.test.ts` AC4 (négy teszt); `adaptive-quality.e2e.ts` AC2, AC4, AC7             |
| AC5 | 3, 4    | `adaptive-quality.test.ts` AC5 (két teszt); `adaptive-quality.e2e.ts` AC5 (két teszt)            |
| AC6 | 3, 5    | `adaptive-quality.test.ts` AC6; `benchmark-results.test.ts` és `flight-report.e2e.ts` KAN-52 AC6 |
| AC7 | 4       | `adaptive-quality.e2e.ts` AC7 (három méret)                                                      |
| AC8 | 3, 4    | `adaptive-quality.test.ts` AC8 (két teszt); `adaptive-quality.e2e.ts` AC8                        |
| AC9 | 5       | `docs.test.ts` KAN-52 AC9                                                                        |

## Graphify queries

- 2. feladat: `graphify explain "recommendResolution()"`, `graphify query "frame time measurement benchmark quality"`
- 3. feladat: `graphify explain "createQualitySwitch()"`
- 4. feladat: `graphify explain "createQualityPanel()"`, `graphify explain "chooseResolution()"`
- 5. feladat: `graphify query "benchmark flight measureFlight resources water"`
