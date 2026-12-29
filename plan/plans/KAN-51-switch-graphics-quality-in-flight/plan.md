Spec: plan/spec/KAN-51-switch-graphics-quality-in-flight/spec.md
Execution: inline

# KAN-51 megvalósítás: felbontás váltása repülés közben

A fejlesztő kérésére mindenhol az ajánlott megoldás került be, a jóváhagyási lépések kimaradtak.

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, god node. A „Change quality” gomb az első képkocka után mást csinál.
- `src/earth/assets.ts`, `createEarthLoader()`: 25 kapcsolat, **magas kockázat**. Csak bővül; a `load()` öt kérése és
  mind-vagy-semmi viselkedése nem változhat, ezt a KAN-31 tesztjei őrzik.
- `src/earth/material.ts`, `createEarthMaterial()`: a `createEarth()` és az `ocean.test.ts` használja; az aláírása marad.
- `src/destinationPanel.ts`, `createDestinationPanel()`: visszaad egy bezáró függvényt.
- Régi tesztek, amelyek a gomb újratöltő viselkedésére építenek: `e2e/loading.e2e.ts` (KAN-34 AC4, AC5, AC6, AC8) a panel
  újraindító gombját használja; `e2e/flight-report.e2e.ts` (KAN-48 AC8) az új váltást méri.

## Szabályok

- Előbb a teszt, utána a kód. Kódmódosítás után `graphify update .`. Az új kódhoz angol komment kell, a `docs/` és a
  játékos szövegei angolok. Commit csak kérésre. Playwright egyszerre egy példányban.

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `tests/quality-switch.test.ts`, `e2e/quality-switch.e2e.ts`; bővül `tests/earth-assets.test.ts`,
`tests/docs.test.ts`, `e2e/flight-report.e2e.ts`, `e2e/loading.e2e.ts`.

**Piros:** hiányzik a panel, a `qualitySwitch.ts`, a `loadMaps()` és a dokumentáció. Az AC2 tesztje már most zöld, mert ma
sincs automatikus váltás; a későbbi rontástól véd. **Zöld:** az 5. feladat végén.

`tests/quality-switch.test.ts`:

```ts
// The replacement of the four maps during the flight, without a browser. The panel and the
// picture are checked by e2e/quality-switch.e2e.ts. See docs/graphics-quality.md.
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { RepeatWrapping, Texture } from "three";
import type { EarthLoadOptions, EarthResolution } from "../src/earth/assets.ts";
import { createEarthMaterial } from "../src/earth/material.ts";
import { createQualitySwitch } from "../src/earth/qualitySwitch.ts";

const names = ["land", "ocean", "surface", "lakes"] as const;

/** Returns four maps named after their level, whose dispose() can be watched. */
const newMaps = (level: string) => {
  const [land, ocean, surface, lakes] = names.map((name) =>
    Object.assign(new Texture(), { name: `${level}/${name}` }),
  );
  return { land, ocean, surface, lakes, dispose: vi.fn() };
};
type Maps = ReturnType<typeof newMaps>;

/** A download that the test finishes; it stops when its signal is aborted. */
interface FakeLoad {
  level: EarthResolution;
  options: EarthLoadOptions;
  maps: Maps;
  succeed: () => void;
  fail: (cause: Error) => void;
}

/** Creates a switch that starts at 1K. The uploads wait only if the test wants it. */
function setUp(upload: (map: Texture) => Promise<void> = async () => {}) {
  const first = newMaps("1k");
  const material = createEarthMaterial(first, 4);
  const loads: FakeLoad[] = [];
  const failure = new AbortController();
  const quality = createQualitySwitch({
    ...{ material, maps: first, resolution: "1k", anisotropy: 4, upload },
    signal: failure.signal,
    load: (level, options) =>
      new Promise((resolve, reject) => {
        const maps = newMaps(level);
        options.signal?.addEventListener("abort", () =>
          reject(options.signal?.reason),
        );
        loads.push({
          ...{ level, options, maps, fail: reject },
          succeed: () => resolve(maps),
        });
      }),
  });
  /** The names of the maps that the globe is drawn from. */
  const drawn = () =>
    names.map(
      (name) => (material.uniforms[`${name}Map`].value as Texture).name,
    );
  return { quality, material, first, loads, failure, drawn };
}
const all = (level: string) => names.map((name) => `${level}/${name}`);

test("AC3, AC5: the four maps change in one step, then the old ones are freed", async () => {
  const seen: string[][] = [];
  const freed: number[] = [];
  const uploaded: Texture[] = [];
  const game = setUp(async (map) => {
    uploaded.push(map);
    seen.push(game.drawn());
    freed.push(game.first.dispose.mock.calls.length);
  });
  const change = game.quality.change("4k");
  assert.deepEqual(game.drawn(), all("1k"));
  game.loads[0].succeed();
  assert.equal(await change, "changed");

  // The old set was complete and in the memory during every upload.
  assert.deepEqual(freed, [0, 0, 0, 0]);
  assert.deepEqual(seen, Array(4).fill(all("1k")));
  assert.deepEqual(game.drawn(), all("4k"));
  assert.equal(game.quality.resolution, "4k");
  assert.equal(game.first.dispose.mock.calls.length, 1);
  assert.equal(game.loads[0].maps.dispose.mock.calls.length, 0);
  // The new maps have the same settings as those of the start.
  assert.equal(uploaded.length, 4);
  for (const map of uploaded) {
    assert.equal(map.wrapS, RepeatWrapping);
    assert.equal(map.anisotropy, 4);
  }

  // The next change frees this set too, but the first one not again.
  const back = game.quality.change("1k");
  game.loads[1].succeed();
  await back;
  assert.equal(game.loads[0].maps.dispose.mock.calls.length, 1);
  assert.equal(game.first.dispose.mock.calls.length, 1);
});

test("AC4: the uniforms of the water are not touched", async () => {
  const { quality, material, loads } = setUp();
  const water = Object.entries(material.uniforms).filter(
    ([name]) => !names.some((map) => name === `${map}Map`),
  );
  const before = water.map(([, { value }]) => value);
  const change = quality.change("2k");
  loads[0].succeed();
  await change;
  water.forEach(([name, { value }], i) => assert.equal(value, before[i], name));
});

test("AC6: a failed download keeps the old maps, and it can be repeated", async () => {
  const { quality, first, loads, drawn } = setUp();
  const failed = quality.change("2k");
  const cause = new Error("lakes.png");
  loads[0].fail(cause);
  await assert.rejects(failed, cause);
  assert.deepEqual(drawn(), all("1k"));
  assert.equal(quality.resolution, "1k");
  assert.equal(first.dispose.mock.calls.length, 0);

  const again = quality.change("2k");
  loads[1].succeed();
  assert.equal(await again, "changed");
  assert.deepEqual(drawn(), all("2k"));
});

test("AC7: a failure of the graphics card frees the new set", async () => {
  let uploads = 0;
  const { quality, first, loads, drawn } = setUp(async () => {
    if (++uploads === 3) throw new Error("out of memory");
  });
  const change = quality.change("4k");
  loads[0].succeed();
  await assert.rejects(change, /out of memory/);
  assert.equal(loads[0].maps.dispose.mock.calls.length, 1);
  assert.equal(first.dispose.mock.calls.length, 0);
  assert.deepEqual(drawn(), all("1k"));
});

test("AC8: a new choice stops the previous one, also during the upload", async () => {
  let release = () => {};
  const { quality, first, loads, drawn } = setUp(
    () => new Promise((resolve) => (release = resolve)),
  );
  // Stopped during the download.
  const one = quality.change("4k");
  const two = quality.change("2k");
  assert.equal(await one, "cancelled");
  assert.equal(loads[0].options.signal?.aborted, true);
  // Stopped after the download, by choosing the current level.
  loads[1].succeed();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(await quality.change("1k"), "cancelled");
  release();
  assert.equal(await two, "cancelled");
  assert.equal(loads[1].maps.dispose.mock.calls.length, 1);
  assert.equal(first.dispose.mock.calls.length, 0);
  assert.deepEqual(drawn(), all("1k"));
  assert.equal(loads.length, 2);
});

test("a stopped game starts no download and stops the running one", async () => {
  const { quality, loads, failure } = setUp();
  const change = quality.change("2k");
  failure.abort();
  assert.equal(await change, "cancelled");
  assert.equal(await quality.change("4k"), "cancelled");
  assert.equal(loads.length, 1);
});
```

`e2e/quality-switch.e2e.ts`:

```ts
// Changing the detail level during the flight (KAN-51): the panel, the four maps that change
// together, and the failures. See docs/graphics-quality.md.
import { expect, test, type Page, type Route } from "@playwright/test";
import { magentaPicture, magentaShare } from "./magenta.ts";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

interface GameState {
  frames: number;
  globe: string;
  waterTime: number;
  foamTime: number;
  controls: { right: boolean };
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GameState }).__flightSmoke(),
  );
const globe = async (page: Page) => (await state(page)).globe;
const changeButton = (page: Page) =>
  page.getByRole("button", { name: "Change quality" });
const panel = (page: Page) => page.locator("#quality-panel");
const level = (page: Page, name: "1K" | "2K" | "4K") =>
  panel(page).getByRole("button", { name });
const message = (page: Page) => page.locator("#quality-panel-status");
const maps = (name: string) =>
  ["lakes.png", "land.webp", "ocean.webp", "surface.png"].map(
    (file) => `/earth/v1.3.0/${name}/${file}`,
  );

/**
 * Starts the flight in 1K and waits for the files that arrive after the start.
 * Returns the requests of the package, which the test can empty.
 */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/")) requests.push(pathname);
  });
  // Counts the decoded pictures that still use memory.
  await page.addInitScript(() => {
    const bitmaps: ImageBitmap[] = [];
    const decode = window.createImageBitmap.bind(window) as (
      ...input: unknown[]
    ) => Promise<ImageBitmap>;
    window.createImageBitmap = async (...input: unknown[]) => {
      const bitmap = await decode(...input);
      bitmaps.push(bitmap);
      return bitmap;
    };
    Object.assign(window, {
      __openBitmaps: () => bitmaps.filter(({ width }) => width > 0).length,
    });
  });
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  await expect.poll(() => requests.length).toBe(10);
  await expect
    .poll(async () => {
      const { waterTime, foamTime } = await state(page);
      return Math.min(waterTime, foamTime);
    })
    .toBeGreaterThan(0);
  requests.length = 0;
  return requests;
}
const openBitmaps = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __openBitmaps: () => number }).__openBitmaps(),
  );
/** Checks that the game draws new pictures. */
async function keepFlying(page: Page) {
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 2);
}
/** Answers the land and the ocean of a level with magenta, which nothing else has. */
async function paint(page: Page, name: string) {
  const picture = await magentaPicture(page);
  await page.route(new RegExp(`/${name}/(land|ocean)\\.webp`), (route) =>
    route.fulfill(picture),
  );
}
/** Holds the requests of a file back. */
async function hold(page: Page, pattern: RegExp) {
  const held: Route[] = [];
  await page.route(pattern, (route) => void held.push(route));
  return held;
}

test("AC1: the panel opens during the flight", async ({ page }) => {
  const requests = await fly(page);
  await page.evaluate(() => Object.assign(window, { __samePage: true }));
  await expect(panel(page)).toBeHidden();
  await changeButton(page).click();
  await expect(changeButton(page)).toHaveAttribute("aria-expanded", "true");
  for (const [name, size] of [
    ["1K", "0.38 MiB"],
    ["2K", "1.20 MiB"],
    ["4K", "3.85 MiB"],
  ] as const) {
    await expect(level(page, name)).toBeEnabled();
    await expect(level(page, name)).toContainText(size);
  }
  await expect(panel(page).locator("[aria-current=true]")).toContainText("1K");

  // The plane flies on and can be steered.
  await keepFlying(page);
  await page.keyboard.down("d");
  await expect.poll(async () => (await state(page)).controls.right).toBe(true);
  await page.keyboard.up("d");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(changeButton(page)).toBeFocused();
  await changeButton(page).click();
  await changeButton(page).click();
  await expect(panel(page)).toBeHidden();
  expect(requests).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __samePage?: boolean }).__samePage,
    ),
  ).toBe(true);
});

test("AC2: a long slowdown does not change a manual level", async ({
  page,
}) => {
  // It draws 300 frames, which takes minutes in CI.
  test.slow();
  // Only the number of the frames counts, and a small picture is drawn faster.
  await page.setViewportSize({ width: 320, height: 240 });
  await page.clock.install();
  await page.addInitScript(() => {
    const slow = window as unknown as { __slow?: boolean };
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      slow.__slow
        ? window.setTimeout(() => callback(performance.now()), 100)
        : request(callback);
  });
  const requests = await fly(page);
  await page.evaluate(() => Object.assign(window, { __slow: true }));
  const { frames } = await state(page);
  await page.clock.runFor(30_000);
  expect((await state(page)).frames).toBeGreaterThan(frames + 250);
  expect(await globe(page)).toBe("1k");
  expect(requests).toEqual([]);
});

test("AC3, AC4, AC5: the four maps change together and the old ones are freed", async ({
  page,
}) => {
  const requests = await fly(page);
  await paint(page, "2k");
  const lakes = await hold(page, /\/2k\/lakes\.png/);
  const before = await openBitmaps(page);
  await changeButton(page).click();
  await level(page, "2K").click();
  await expect(message(page)).toHaveText("Loading 2K… 3 of 4 files ready");
  // Three new maps are ready, but the globe is still complete in 1K.
  await keepFlying(page);
  expect(await openBitmaps(page)).toBe(before + 3);
  expect(await magentaShare(page)).toBeLessThan(0.01);
  expect(await globe(page)).toBe("1k");
  const { waterTime } = await state(page);

  await lakes[0].continue();
  await expect.poll(() => globe(page)).toBe("2k");
  await expect.poll(() => magentaShare(page)).toBeGreaterThan(0.3);
  await expect(panel(page)).toBeHidden();
  expect(requests.sort()).toEqual(maps("2k"));
  expect((await state(page)).waterTime).toBeGreaterThan(waterTime);
  expect(await openBitmaps(page)).toBe(before);
  await changeButton(page).click();
  await expect(panel(page).locator("[aria-current=true]")).toContainText("2K");
});

test("AC6, AC7: a failed map keeps the old globe, and the flight goes on", async ({
  page,
}) => {
  await page.goto("/");
  await paint(page, "1k");
  const requests = await fly(page);
  await expect.poll(() => magentaShare(page)).toBeGreaterThan(0.3);
  const before = await openBitmaps(page);
  const lakes = await hold(page, /\/4k\/lakes\.png/);
  await changeButton(page).click();
  await level(page, "4K").click();
  await expect(message(page)).toHaveText("Loading 4K… 3 of 4 files ready");
  // The result is shown even if the player closed the panel.
  await changeButton(page).click();
  await expect(panel(page)).toBeHidden();
  await lakes[0].fulfill({ status: 429, headers: { "Retry-After": "7" } });
  await expect(message(page)).toHaveText(
    "4K could not be loaded. The flight goes on in 1K. Try again in 7 seconds.",
  );
  await keepFlying(page);
  expect(await globe(page)).toBe("1k");
  expect(await magentaShare(page)).toBeGreaterThan(0.3);
  expect(await openBitmaps(page)).toBe(before);
  await expect(page.locator("#error")).toBeHidden();
  // Nothing is repeated without the player.
  expect(requests.sort()).toEqual(maps("4k"));

  await page.unroute(/\/4k\/lakes\.png/);
  await level(page, "4K").click();
  await expect.poll(() => globe(page)).toBe("4k");
  expect(await magentaShare(page)).toBeLessThan(0.01);
  expect(await openBitmaps(page)).toBe(before);
});

test("AC8: another choice stops the running one", async ({ page }) => {
  await fly(page);
  const stopped: string[] = [];
  page.on("requestfailed", (request) => stopped.push(request.url()));
  await hold(page, /\/4k\/lakes\.png/);
  const before = await openBitmaps(page);
  await changeButton(page).click();
  await level(page, "4K").click();
  await expect(message(page)).toHaveText("Loading 4K… 3 of 4 files ready");
  await level(page, "2K").click();
  await expect.poll(() => globe(page)).toBe("2k");
  expect(stopped.filter((url) => url.includes("/4k/lakes"))).toHaveLength(1);

  await changeButton(page).click();
  await level(page, "4K").click();
  await expect(message(page)).toHaveText("Loading 4K… 3 of 4 files ready");
  await level(page, "2K").click();
  await expect(message(page)).toHaveText("");
  await keepFlying(page);
  expect(await globe(page)).toBe("2k");
  expect(await openBitmaps(page)).toBe(before);
});

test("AC9: only a remembered mode follows the change, and only after success", async ({
  page,
}) => {
  const saved = () =>
    page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  await fly(page);
  await changeButton(page).click();
  await level(page, "2K").click();
  await expect.poll(() => globe(page)).toBe("2k");
  expect(await saved()).toEqual({});

  await page.evaluate(() => localStorage.setItem("earth-quality", "auto"));
  await page.route(/\/4k\/lakes\.png/, (route) =>
    route.fulfill({ status: 404 }),
  );
  await changeButton(page).click();
  await level(page, "4K").click();
  await expect(message(page)).toContainText("4K could not be loaded.");
  expect(await saved()).toEqual({ "earth-quality": "auto" });
  await level(page, "1K").click();
  await expect.poll(() => globe(page)).toBe("1k");
  expect(await saved()).toEqual({ "earth-quality": "1k" });

  await changeButton(page).click();
  await panel(page)
    .getByRole("button", { name: "Restart with the quality screen" })
    .click();
  await expect(
    page.getByRole("button", { name: "Start flight" }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: /– 1K/ })).toBeChecked();
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC10: the panel fits, and only one panel is open", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const original = WebGL2RenderingContext.prototype.getParameter;
        WebGL2RenderingContext.prototype.getParameter = function (name) {
          return name === this.MAX_TEXTURE_SIZE
            ? 2048
            : original.call(this, name);
        };
      });
      await page.route(/\/2k\/lakes\.png/, (route) =>
        route.fulfill({ status: 404 }),
      );
      await fly(page);
      await changeButton(page).tap();
      await expect(level(page, "4K")).toBeDisabled();
      await expect(level(page, "4K")).toContainText("not supported");
      await level(page, "2K").tap();
      // The panel is the tallest with the message.
      await expect(message(page)).toContainText("2K could not be loaded.");
      const box = (await panel(page).boundingBox())!;
      const button = (await changeButton(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const item of await panel(page).getByRole("button").all()) {
        await expect(item).toBeInViewport({ ratio: 1 });
        expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      }

      const other = page.locator("#destination");
      await page.locator("#destination-open").tap();
      await expect(other).toBeVisible();
      await expect(panel(page)).toBeHidden();
      await changeButton(page).tap();
      await expect(panel(page)).toBeVisible();
      await expect(other).toBeHidden();
    });
  });
```

A többi tesztfájl változása:

```diff
diff --git a/e2e/flight-report.e2e.ts b/e2e/flight-report.e2e.ts
index 5a6f7d0..3686895 100644
--- a/e2e/flight-report.e2e.ts
+++ b/e2e/flight-report.e2e.ts
@@ -132 +132,4 @@ test.describe("KAN-48 in benchmark mode", () => {
-      await choose(page, level);
+      const panel = page.locator("#quality-panel");
+      await panel.getByRole("button", { name: level }).click();
+      // The panel closes when the new maps are visible (KAN-51 AC5).
+      await expect(panel).toBeHidden();
diff --git a/e2e/loading.e2e.ts b/e2e/loading.e2e.ts
index cf71a1b..cf0f691 100644
--- a/e2e/loading.e2e.ts
+++ b/e2e/loading.e2e.ts
@@ -1051,0 +1052,7 @@ const changeButton = (page: Page) =>
+/** Opens the quality screen again from the panel of the flight (KAN-51). */
+const restart = async (page: Page) => {
+  await changeButton(page).click();
+  await page
+    .getByRole("button", { name: "Restart with the quality screen" })
+    .click();
+};
@@ -1234,0 +1242 @@ for (const broken of ["access", "getItem", "setItem", "removeItem"])
+      // The clock stands, so nothing is drawn; that would take minutes in CI.
@@ -1237 +1245 @@ for (const broken of ["access", "getItem", "setItem", "removeItem"])
-      // The way back does not need the storage.
+      // The way back does not need the storage. Before the first frame it has no panel.
@@ -1249 +1257 @@ test("KAN-34 AC5: the button in the flight changes the saved mode", async ({
-  await changeButton(page).click();
+  await restart(page);
@@ -1305 +1313,2 @@ test("KAN-34 AC6: clearing the checkbox removes the saved mode at once", async (
-  await changeButton(page).click();
+  expect(await startedLevel(page)).toBe("2k");
+  await restart(page);
@@ -1338 +1347 @@ test("KAN-34 AC8: the keyboard is enough to save and to change", async ({
-  expect(await readyLevel(page)).toBe("1k");
+  expect(await startedLevel(page)).toBe("1k");
@@ -1340,2 +1349,9 @@ test("KAN-34 AC8: the keyboard is enough to save and to change", async ({
-  await page.keyboard.press("Tab");
-  await expect(changeButton(page)).toBeFocused();
+  await expect(page.locator("#destination-open")).toBeVisible();
+  await changeButton(page).focus();
+  await page.keyboard.press("Enter");
+  await expect(page.locator("#quality-panel")).toBeVisible();
+  // The three levels, then the way back to this screen.
+  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
+  await expect(
+    page.getByRole("button", { name: "Restart with the quality screen" }),
+  ).toBeFocused();
@@ -1376,0 +1393,3 @@ for (const [width, height] of [
+      await page
+        .getByRole("button", { name: "Restart with the quality screen" })
+        .tap();
diff --git a/tests/docs.test.ts b/tests/docs.test.ts
index 40b5605..5fcca47 100644
--- a/tests/docs.test.ts
+++ b/tests/docs.test.ts
@@ -204,0 +205,15 @@ test("KAN-50 AC9: the drawing of the rivers is documented", () => {
+test("KAN-51 AC11: the change of the quality during the flight is documented", () => {
+  const quality = read("docs/graphics-quality.md");
+  for (const topic of [
+    ...["src/qualityPanel.ts", "src/earth/qualitySwitch.ts", "loadMaps()"],
+    ...["createQualitySwitch()", "Restart with the quality screen", "disposed"],
+    ...["one step", "stays visible", "e2e/quality-switch.e2e.ts"],
+  ])
+    assert.ok(quality.includes(topic), topic);
+  assert.ok(read("docs/earth-assets.md").includes("loadMaps(resolution"));
+  assert.ok(read("docs/earth-surface.md").includes("setMaps()"));
+  const architecture = read("docs/architecture.md");
+  for (const file of ["src/qualityPanel.ts", "src/earth/qualitySwitch.ts"])
+    assert.ok(architecture.includes(file), file);
+});
+
diff --git a/tests/earth-assets.test.ts b/tests/earth-assets.test.ts
index 506209d..df14a9c 100644
--- a/tests/earth-assets.test.ts
+++ b/tests/earth-assets.test.ts
@@ -630,0 +631,35 @@ test("KAN-31 AC4: every prepared file is counted once, in completion order", asy
+test("KAN-51 AC4, AC7: the maps of a level load without the terrain, all or none", async () => {
+  const { createEarthLoader, EarthAssetError } = await loaderModule();
+  const maps = startupFiles("2k").filter((file) => file !== "terrain.bin");
+  const browser = fakeBrowser();
+  const loader = createEarthLoader({ source: "local" });
+  const totals: number[] = [];
+  const loading = loader.loadMaps("2k", {
+    onProgress: ({ total }) => totals.push(total),
+  });
+  assert.deepEqual(browser.files(), [...maps].sort());
+  browser.respondAll();
+  const { land, ocean, surface, lakes, dispose } = await loading;
+  assert.deepEqual(totals, [4, 4, 4, 4]);
+  for (const [name, map] of Object.entries({ land, ocean, surface, lakes })) {
+    assert.match((map.image as unknown as FakeBitmap).file, RegExp(name));
+    assert.equal(
+      map.colorSpace,
+      /land|ocean/.test(name) ? SRGBColorSpace : NoColorSpace,
+    );
+  }
+  dispose();
+  assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));
+
+  // The last map fails after the others are ready.
+  const second = fakeBrowser();
+  const failure = rejection(loader.loadMaps("4k"));
+  for (const { file, respond } of second.requests)
+    if (file !== "4k/lakes.png") respond();
+  await settle();
+  second.find("4k/lakes.png").respond(404, "missing");
+  assert.ok((await failure) instanceof EarthAssetError);
+  assert.equal(second.bitmaps.length, 3);
+  assert.ok(second.bitmaps.every(({ closed }) => closed === 1));
+});
+
```

### 2. Stage replacement textures (AC3, AC4, AC7) — magas kockázat — kész

**Fájlok:** `src/earth/assets.ts`, `src/earth/material.ts`, `src/earth/quality.ts`, `tests/quality.test.ts`.

- `loadMaps()` a négy térképet tölti; a fájllista közös a `load()` metódussal.
- A térképek ismétlése és anizotrópiája, valamint a négy uniform együttes cseréje külön függvény.
- Egységteszt: `KAN-51 AC1: the size of a change leaves out the terrain` – a szint mérete mínusz 263 682 bájt.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts tests/quality.test.ts tests/ocean.test.ts`

### 3. Commit or discard a quality change (AC3, AC5, AC6, AC7, AC8) — kész

**Fájlok:** új `src/earth/qualitySwitch.ts`; `vitest.config.ts`, `docs/COVERAGE.md`.

- Letöltés, feltöltés, csere, majd a régi készlet felszabadítása; hibánál és leállításnál az újé.

**Ellenőrzés:** `npx vitest run tests/quality-switch.test.ts`

### 4. A panel (AC1, AC2, AC8, AC9, AC10) — magas kockázat: `start()` — kész

**Fájlok:** új `src/qualityPanel.ts`; `src/main.ts`, `src/destinationPanel.ts`, `index.html`, `src/style.css`.

**Ellenőrzés:** `npx playwright test e2e/quality-switch.e2e.ts e2e/loading.e2e.ts e2e/flight-report.e2e.ts e2e/destination.e2e.ts`

### 5. Dokumentáció (AC11) — kész

**Fájlok:** `docs/graphics-quality.md`, `docs/earth-assets.md`, `docs/earth-surface.md`, `docs/architecture.md`,
`docs/controls.md`, `docs/browser-tests.md`, `docs/performance-baseline.md`.

**Ellenőrzés:** `npx vitest run tests/docs.test.ts tests/quality.test.ts`

## Lefedettség

| AC   | Feladat | Teszt                                                                                             |
| ---- | ------- | ------------------------------------------------------------------------------------------------- |
| AC1  | 2, 4    | `quality-switch.e2e.ts` AC1; `quality.test.ts` KAN-51 AC1                                         |
| AC2  | 4       | `quality-switch.e2e.ts` AC2                                                                       |
| AC3  | 2, 3    | `quality-switch.test.ts` AC3, AC5; `quality-switch.e2e.ts` AC3, AC4, AC5                          |
| AC4  | 2       | `earth-assets.test.ts` KAN-51 AC4, AC7; `quality-switch.test.ts` AC4; `quality-switch.e2e.ts` AC3 |
| AC5  | 3       | `quality-switch.test.ts` AC3, AC5; `flight-report.e2e.ts` KAN-48 AC8 (a grafikus kártyán)         |
| AC6  | 3, 4    | `quality-switch.test.ts` AC6; `quality-switch.e2e.ts` AC6, AC7                                    |
| AC7  | 2, 3    | `quality-switch.test.ts` AC7; `earth-assets.test.ts` KAN-51; `quality-switch.e2e.ts` AC6, AC7     |
| AC8  | 3, 4    | `quality-switch.test.ts` AC8; `quality-switch.e2e.ts` AC8                                         |
| AC9  | 4       | `quality-switch.e2e.ts` AC9; `loading.e2e.ts` KAN-34 AC5, AC6                                     |
| AC10 | 4       | `quality-switch.e2e.ts` AC10 (két méret)                                                          |
| AC11 | 5       | `docs.test.ts` KAN-51 AC11                                                                        |

## Graphify queries

- 2. feladat: `graphify explain "createEarthLoader()"`, `graphify explain "createEarthMaterial()"`
- 3. feladat: `graphify query "change quality resolution switch maps texture material dispose"`
- 4. feladat: `graphify explain "createDestinationPanel()"`, `graphify explain "chooseResolution()"`
- 5. feladat: `graphify query "graphics quality documentation"`
