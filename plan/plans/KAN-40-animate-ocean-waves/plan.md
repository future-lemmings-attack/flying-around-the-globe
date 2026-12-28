Spec: plan/spec/KAN-40-animate-ocean-waves/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-40 megvalósítás: Animate Ocean Waves

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, a legnagyobb god node. A betöltőt már a `start()`
  hozza létre, és átadja a `loadUntilReady()` függvénynek, mert a hullámok ugyanazt használják.
- `src/earth/material.ts`, `createEarthMaterial()`: **magas kockázat**, a KAN-37 és KAN-38 színei
  ezen múlnak. A hullám nélküli kép nem változhat.
- `src/earth/assets.ts`, `loadWater()`: a játék eddig nem hívta, csak a KAN-31 tesztjei.
- `e2e/loading.e2e.ts`: a pontos kéréslistákat és időzítőket ellenőrző tesztek érintettek lehetnek.

## Szabályok

- Kódmódosítás után `graphify update .`. Előbb a teszt, utána a kód. Az új kódhoz angol komment
  kell, a `docs/` angol. Commit csak kérésre. Playwright egyszerre egy példányban fusson.

## Rögzített interfészek

| Hely                    | Név                                                                      | Szerep                                              |
| ----------------------- | ------------------------------------------------------------------------ | --------------------------------------------------- |
| `src/earth/ocean.ts`    | `createOcean(material)`                                                  | hullámkezelő: `setWaves()`, `update(delta)`, `time` |
| `src/earth/ocean.ts`    | `WAVES`                                                                  | a két réteg (`a`, `b`) mérete (`size`) és sebessége |
| `src/earth/ocean.ts`    | `FADE_IN`                                                                | a beúszás hossza, 2 másodperc                       |
| `src/earth/material.ts` | uniformok                                                                | `waveMapA/B`, `waveOffsetA/B`, `waveStrength`       |
| `src/earth/material.ts` | `WAVE_STEEPNESS`, `RIPPLE_STRENGTH`, `GLINT_STRENGTH`, `GLINT_SHARPNESS` | a kinézet hangolása                                 |
| `src/earth/assets.ts`   | `loadWater()`                                                            | `{ waveA, waveB, dispose }`                         |
| `__flightSmoke()`       | `waterTime`                                                              | ennyi másodperce mozog a víz, 0, ha statikus        |

## 1. AC-tesztek — kész

**Fájlok:** `tests/ocean.test.ts` (új), `e2e/ocean.e2e.ts` (új), `tests/earth-assets.test.ts`,
`tests/docs.test.ts`. **Kritériumok:** AC1–AC8.

**Piros:** mindegyik: hiányzik az `ocean.ts` és a `docs/ocean.md`, a játék nem kér hullámokat, a
betöltő pedig a `noise.png`-t is lekéri. **Kezdettől zöld őr:** `earth.e2e.ts` `KAN-37 AC6` (AC7).

**Ellenőrzés:** `npx vitest run ocean docs earth-assets`, `npx playwright test ocean.e2e`.

### `tests/ocean.test.ts`

```ts
// The waves of the ocean: their speed, the start of the effect and the static water. The
// picture is checked by e2e/ocean.e2e.ts. See docs/ocean.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { RepeatWrapping, Texture, type Vector2 } from "three";
import { createEarthMaterial } from "../src/earth/material.ts";
import { FADE_IN, WAVES, createOcean } from "../src/earth/ocean.ts";

const newMaterial = () => {
  const [land, ocean, surface, lakes] = Array.from(
    { length: 4 },
    () => new Texture(),
  );
  return createEarthMaterial({ land, ocean, surface, lakes }, 1);
};
const newWaves = () => ({ waveA: new Texture(), waveB: new Texture() });

test("AC2: the two layers move with different speeds and directions", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  ocean.setWaves(newWaves());
  const offsets = ["waveOffsetA", "waveOffsetB"].map(
    (name) => material.uniforms[name].value as Vector2,
  );
  const before = offsets.map((offset) => offset.clone());
  ocean.update(0.5);
  /** The way of each layer in scene units per second. */
  const [a, b] = offsets.map((offset, i) =>
    offset
      .clone()
      .sub(before[i])
      .multiplyScalar([WAVES.a, WAVES.b][i].size / 0.5),
  );
  const [slow, fast] = [a.length(), b.length()].sort((x, y) => x - y);
  assert.ok(slow > 0);
  assert.ok(fast >= slow * 1.2, `${slow} ${fast}`);
  assert.ok(Math.abs(a.clone().normalize().dot(b.clone().normalize())) < 0.95);
});

test("AC2: the offsets stay small in a long flight and do not jump", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  ocean.setWaves(newWaves());
  const offset = material.uniforms.waveOffsetA.value as Vector2;
  for (let i = 0; i < 3000; i++) {
    const before = offset.clone();
    ocean.update(0.5);
    for (const axis of ["x", "y"] as const) {
      assert.ok(Math.abs(offset[axis]) < 1);
      // A whole tile is not visible, because the texture repeats.
      const step = Math.abs(offset[axis] - before[axis]);
      assert.ok(Math.min(step, 1 - step) < 0.1, `${step}`);
    }
  }
  assert.equal(ocean.time, 1500);
});

test("AC4, AC5: without the textures the water is static", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  for (let i = 0; i < 100; i++) ocean.update(0.05);
  assert.equal(ocean.time, 0);
  assert.equal(material.uniforms.waveStrength.value, 0);
  // The shader always has a texture to read.
  assert.ok(material.uniforms.waveMapA.value instanceof Texture);
  assert.ok(material.uniforms.waveMapB.value instanceof Texture);
});

test("AC5: the waves appear gradually in two seconds", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  const waves = newWaves();
  ocean.setWaves(waves);
  assert.equal(FADE_IN, 2);
  assert.equal(material.uniforms.waveMapA.value, waves.waveA);
  assert.equal(material.uniforms.waveMapB.value, waves.waveB);
  for (const { wrapS, wrapT } of Object.values(waves))
    assert.deepEqual([wrapS, wrapT], [RepeatWrapping, RepeatWrapping]);
  const strength = () => material.uniforms.waveStrength.value as number;
  assert.equal(strength(), 0);
  let previous = 0;
  for (let i = 0; i < 20; i++) {
    ocean.update(0.1);
    assert.ok(strength() > previous && strength() - previous < 0.1);
    previous = strength();
  }
  assert.ok(Math.abs(strength() - 1) < 1e-9);
  ocean.update(5);
  assert.equal(strength(), 1);
});
```

### `e2e/ocean.e2e.ts`

```ts
// The moving water: its picture on an empty page, and its late loading in the game. See
// docs/ocean.md.
import { expect, test, type Page, type Route } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 360 } });

type Rgb = [number, number, number];
const land: Rgb = [160, 120, 80];
const ocean: Rgb = [20, 60, 160];
const none: Rgb = [0, 0, 0];
const full: Rgb = [255, 255, 255];
/** What covers the whole globe. */
const covers = {
  ocean: { surface: none, lakes: none },
  land: { surface: full, lakes: none },
  lake: { surface: full, lakes: full },
} as const;

/** One picture. The camera looks at the place from the given direction. */
interface Shot {
  at: [lat: number, lon: number];
  /** Seconds after the waves were set; the shots are in the order of time. */
  time: number;
  /** Degrees between the camera and straight up, towards the shadows. */
  tilt?: number;
}
interface Scenery {
  cover: keyof typeof covers;
  /** The layers that have a pattern; the others are flat. Undefined: no textures. */
  layers?: ("a" | "b")[];
  shots: Shot[];
  /** Half of the width of the picture in scene units. */
  extent?: number;
}

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

/** Draws the shots with one globe. Returns the colours of each, 32 × 32 pixels. */
const draw = (page: Page, scenery: Scenery) =>
  page.evaluate(
    async ({ layers, shots, extent = 0.3, maps }) => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts", "/src/earth/ocean.ts"],
        ...["/src/flight.ts", "/src/shadows.ts"],
      ];
      const [
        THREE,
        { createEarth },
        { createOcean },
        { latLonToVector },
        { calculateShadowOffset },
      ] = (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/ocean.ts"),
        typeof import("../src/flight.ts"),
        typeof import("../src/shadows.ts"),
      ];
      const color = (value: readonly number[], srgb: boolean) => {
        const data = new Uint8Array([...value, 255]);
        const texture = new THREE.DataTexture(data, 1, 1);
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      };
      /** A normal map: round hills, or flat water. */
      const wave = (pattern: boolean) => {
        const width = 32;
        const data = new Uint8Array(width * width * 4).fill(255);
        for (let i = 0; i < width * width; i++) {
          const x = ((i % width) / width) * 2 * Math.PI;
          const y = (Math.floor(i / width) / width) * 2 * Math.PI;
          data[i * 4] = pattern ? 128 + 60 * Math.sin(2 * x) : 128;
          data[i * 4 + 1] = pattern ? 128 + 60 * Math.sin(2 * y) : 128;
        }
        const texture = new THREE.DataTexture(data, width, width);
        texture.magFilter = texture.minFilter = THREE.LinearFilter;
        texture.needsUpdate = true;
        return texture;
      };
      const earth = createEarth(
        {
          land: color(maps.land, true),
          ocean: color(maps.ocean, true),
          surface: color(maps.surface, false),
          lakes: color(maps.lakes, false),
        },
        1,
      );
      const water = createOcean(
        earth.material as import("three").ShaderMaterial,
      );
      if (layers)
        water.setWaves({
          waveA: wave(layers.includes("a")),
          waveB: wave(layers.includes("b")),
        });
      const scene = new THREE.Scene();
      scene.add(earth);
      const size = 32;
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(size, size);
      let now = 0;
      return shots.map(({ at: [lat, lon], time, tilt = 0 }) => {
        water.update(time - now);
        now = time;
        const up = latLonToVector(
          THREE.MathUtils.degToRad(lat),
          THREE.MathUtils.degToRad(lon),
        );
        const toShadow = calculateShadowOffset(up, 1).normalize();
        const angle = THREE.MathUtils.degToRad(tilt);
        const camera = new THREE.OrthographicCamera(
          ...([-extent, extent, extent, -extent, 0.1, 30] as const),
        );
        camera.position
          .copy(up)
          .multiplyScalar(10)
          .addScaledVector(up, 5 * Math.cos(angle))
          .addScaledVector(toShadow, 5 * Math.sin(angle));
        camera.up.copy(toShadow);
        camera.lookAt(up.clone().multiplyScalar(10));
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const pixels = new Uint8Array(size * size * 4);
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return [...pixels];
      });
    },
    { ...scenery, maps: { land, ocean, ...covers[scenery.cover] } },
  );
/** Returns the largest difference of two pictures, from 0 to 255. */
const difference = (a: number[], b: number[]) =>
  a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
/** Returns the average of the red, green and blue of a picture. */
const brightness = (picture: number[]) =>
  picture.reduce((sum, value, i) => sum + (i % 4 < 3 ? value : 0), 0) /
  ((picture.length / 4) * 3);

const pacific: Shot["at"] = [5, -150];

for (const layer of ["a", "b"] as const)
  test(`AC2: layer ${layer} moves on the ocean while the camera stands`, async ({
    page,
  }) => {
    await openEmptyPage(page);
    const shots = [3, 3.5].map((time) => ({ at: pacific, time }));
    const [first, second] = await draw(page, {
      ...{ cover: "ocean", layers: [layer], shots },
    });
    expect(difference(first, second)).toBeGreaterThan(5);
  });

for (const cover of ["land", "lake"] as const)
  test(`AC2, AC3: the ${cover} neither moves nor glints`, async ({ page }) => {
    await openEmptyPage(page);
    const [first, second, tilted] = await draw(page, {
      cover,
      layers: ["a", "b"],
      shots: [
        { at: pacific, time: 3 },
        { at: pacific, time: 4 },
        { at: pacific, time: 4, tilt: 30 },
      ],
    });
    expect(difference(first, second)).toBe(0);
    expect(difference(first, tilted)).toBeLessThanOrEqual(1);
  });

test("AC3: the glint is seen from the side that mirrors the light", async ({
  page,
}) => {
  await openEmptyPage(page);
  for (const layers of [[], ["a", "b"]] as ("a" | "b")[][]) {
    const [above, mirrored, behind] = await draw(page, {
      cover: "ocean",
      layers,
      shots: [
        { at: pacific, time: 3 },
        { at: pacific, time: 3, tilt: 30 },
        { at: pacific, time: 3, tilt: -30 },
      ],
    });
    expect(brightness(mirrored)).toBeGreaterThan(brightness(above) + 10);
    expect(brightness(mirrored)).toBeGreaterThan(brightness(behind) + 10);
  }
});

test("AC5: the ocean has the colour of the map without the waves", async ({
  page,
}) => {
  await openEmptyPage(page);
  const shots = [
    { at: pacific, time: 0 },
    { at: pacific, time: 5, tilt: 30 },
  ];
  // The textures alone change nothing in the first moment.
  const [arrived] = await draw(page, {
    ...{ cover: "ocean", layers: ["a", "b"], shots },
  });
  for (const picture of [
    ...(await draw(page, { cover: "ocean", shots })),
    arrived,
  ])
    for (let i = 0; i < picture.length; i++)
      if (i % 4 < 3)
        expect(Math.abs(picture[i] - ocean[i % 4])).toBeLessThanOrEqual(2);
});

test("AC6: the waves continue across the date line and at the poles", async ({
  page,
}) => {
  await openEmptyPage(page);
  const near = 0.00001;
  const pictures = await draw(page, {
    cover: "ocean",
    layers: ["a", "b"],
    extent: 0.001,
    shots: (
      [
        [10, 180 - near],
        [10, -180 + near],
        [-55, 180 - near],
        [-55, -180 + near],
        [90 - near, 20],
        [90 - near, -160],
        [-90 + near, 70],
        [-90 + near, -110],
      ] as Shot["at"][]
    ).map((at) => ({ at, time: 3 })),
  });
  for (let i = 0; i < pictures.length; i += 2) {
    const middles = pictures.slice(i, i + 2).map((picture) => {
      const middle = (32 * 16 + 16) * 4;
      return picture.slice(middle, middle + 3);
    });
    expect(difference(middles[0], middles[1]), `${i}`).toBeLessThanOrEqual(3);
    // Not black, as after a division by zero.
    expect(Math.max(...middles[0])).toBeGreaterThan(50);
  }
});

interface WaterState {
  frames: number;
  gameTime: number;
  bank: number;
  /** Seconds since the water moves; 0 if it is static. */
  waterTime: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => WaterState }
      ).__flightSmoke?.() ?? null,
  );
/** Checks that the time goes on and that the A key turns the plane. */
async function expectFlying(page: Page) {
  const before = (await state(page))!.gameTime;
  await page.keyboard.down("a");
  await expect.poll(async () => (await state(page))!.bank).toBeGreaterThan(0.2);
  await page.keyboard.up("a");
  expect((await state(page))!.gameTime).toBeGreaterThan(before);
  await expect(page.locator("#error")).toBeHidden();
}

test("AC1: the waves are requested only when the plane can be controlled", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const requests: object[] = [];
    let held: FrameRequestCallback[] | undefined = [];
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      held ? held.push(callback) : frame(callback);
    const load = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const name = String(input).split("/").at(-1)!;
      if (/^(wave|noise)/.test(name)) {
        const { __flightSmoke } = window as unknown as {
          __flightSmoke: () => {
            frames: number;
            controls: { left: boolean };
          };
        };
        // A key pressed at this moment already belongs to the plane.
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
        const { frames, controls } = __flightSmoke();
        window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyA" }));
        const hud = !document.querySelector<HTMLElement>("#hud")!.hidden;
        requests.push({ name, frames, left: controls.left, hud });
      }
      return load(input, init);
    };
    Object.assign(window, {
      __water: {
        requests,
        release: () => {
          const callbacks = held ?? [];
          held = undefined;
          callbacks.forEach((callback) => frame(callback));
        },
      },
    });
  });
  const requests = () =>
    page.evaluate(
      () =>
        (window as unknown as { __water: { requests: object[] } }).__water
          .requests,
    );
  await startGame(page);
  await expect(page.locator("#loading").getByRole("status")).toContainText(
    "Getting ready for takeoff…",
  );
  await expect.poll(() => state(page)).not.toBeNull();
  // Everything is ready except the first frame.
  expect(await requests()).toEqual([]);
  await page.evaluate(() =>
    (
      window as unknown as { __water: { release: () => void } }
    ).__water.release(),
  );
  await expect
    .poll(async () => (await state(page))!.waterTime)
    .toBeGreaterThan(0);
  const ready = { frames: 1, left: true, hud: true };
  expect(await requests()).toEqual([
    { name: "wave-a.png", ...ready },
    { name: "wave-b.png", ...ready },
  ]);
  // The water moves with the time of the game.
  const { waterTime } = (await state(page))!;
  await expect
    .poll(async () => (await state(page))!.waterTime)
    .toBeGreaterThan(waterTime);
});

for (const file of ["wave-a.png", "wave-b.png"])
  for (const [problem, answer] of [
    ["is missing", (route: Route) => route.fulfill({ status: 404 })],
    ["breaks off", (route: Route) => route.abort()],
    ["never arrives", () => {}],
  ] as const)
    test(`AC4: the flight goes on if ${file} ${problem}`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let asked = 0;
      await page.route(`**/${file}`, (route) => {
        asked++;
        return answer(route);
      });
      await startGame(page);
      await expect.poll(() => asked).toBe(1);
      await expectFlying(page);
      expect((await state(page))!.waterTime).toBe(0);
      expect(errors).toEqual([]);
    });
```

### `e2e/loading.e2e.ts` (változás)

A `KAN-36 AC3`, `KAN-36 AC4` és `KAN-37 AC5` az első képkocka utáni két hullámkérést is várja. Az első
képkocka előtt továbbra is pontosan az öt indulófájl kérhető le.

### `tests/earth-assets.test.ts` és `tests/docs.test.ts` (változások)

```diff
diff --git a/tests/docs.test.ts b/tests/docs.test.ts
index 1ead734..c44ec25 100644
--- a/tests/docs.test.ts
+++ b/tests/docs.test.ts
@@ -127 +127,18 @@ test("KAN-39 AC9: the flight above the terrain is documented", () => {
 });
+
+test("KAN-40 AC8: the moving water is documented", () => {
+  const ocean = read("docs/ocean.md");
+  for (const topic of [
+    ...["createOcean()", "setWaves()", "loadWater()", "markFirstFrame()"],
+    ...["wave-a.png", "wave-b.png", "ocean.glsl", "WAVES", "GLINT_STRENGTH"],
+    ...["static", "FADE_IN", "waterTime", "noise.png"],
+  ])
+    assert.ok(ocean.includes(topic), topic);
+  assert.doesNotMatch(ocean, /[áéíóöőúüű]/i);
+  assert.ok(read("README.md").includes("(docs/ocean.md)"));
+  assert.ok(read("docs/architecture.md").includes("src/earth/ocean.ts"));
+  assert.doesNotMatch(
+    read("docs/earth-surface.md"),
+    /moving water is not drawn yet/,
+  );
+});
diff --git a/tests/earth-assets.test.ts b/tests/earth-assets.test.ts
index ec41b0d..ed01a31 100644
--- a/tests/earth-assets.test.ts
+++ b/tests/earth-assets.test.ts
@@ -575,3 +575,3 @@ test("KAN-31 AC3: colours are sRGB, data layers are decoded unchanged", async ()
   browser.respondAll();
-  const { waveA, waveB, noise } = await loadingWater;
+  const { waveA, waveB } = await loadingWater;

@@ -579,5 +579,5 @@ test("KAN-31 AC3: colours are sRGB, data layers are decoded unchanged", async ()
     assert.equal(texture.colorSpace, SRGBColorSpace);
-  for (const texture of [surface, lakes, waveA, waveB, noise])
+  for (const texture of [surface, lakes, waveA, waveB])
     assert.equal(texture.colorSpace, NoColorSpace);
-  assert.equal(browser.bitmaps.length, 7);
+  assert.equal(browser.bitmaps.length, 6);
   for (const { file, options } of browser.bitmaps) {
@@ -756,3 +756,4 @@ test("KAN-31 AC8: the water layers wait for the first playable frame", async ()
     browser.requests.slice(5).map(({ url }) => url),
-    ["wave-a.png", "wave-b.png", "noise.png"].map((file) => prefix + file),
+    // noise.png is not used yet, so it is not downloaded (KAN-40).
+    ["wave-a.png", "wave-b.png"].map((file) => prefix + file),
   );
@@ -778,3 +779,3 @@ test("KAN-31 AC9: optional layers, the manifest and licences are not requested",
   await settle();
-  assert.equal(browser.requests.length, 8);
+  assert.equal(browser.requests.length, 7);
   for (const { file } of browser.requests)
```

## 2. A hullámok betöltése — kész

**Fájl:** `src/earth/assets.ts`. A `loadWater()` csak a két hullámtextúrát kéri le.

**Kritérium:** AC1. **Tesztek:** `earth-assets.test.ts` `KAN-31 AC3`, `AC8`, `AC9`.

## 3. A hullám és a csillanás (magas kockázat) — kész

**Fájlok:** `src/earth/ocean.ts` (új), `src/earth/shaders/ocean.glsl` (új),
`src/earth/shaders/earth.frag.glsl`, `src/earth/material.ts`, `src/earth/createEarth.ts`.

**Változás:** a shader három irányból vetíti a két normáltérképet, és az eredővel árnyalja a vizet,
majd a kamera iránya szerint csillanást ad hozzá, a víz arányával súlyozva. A hullámkezelő az
eltolásokat és az erőt az eltelt időből számolja. Az anyag semleges textúrával indul.

**Kritériumok:** AC2, AC3, AC5, AC6. **Tesztek:** `ocean.test.ts`, `ocean.e2e.ts` AC2–AC6; az
`earth.e2e.ts` és a `terrain.e2e.ts` zöld marad.

## 4. Bekötés a játékba (magas kockázat) — kész

**Fájl:** `src/main.ts`. Az első képkocka és az irányítás bekötése után indul a letöltés; a hiba csak
figyelmeztetés a konzolon. A víz a képkockák idejével lép.

**Kritériumok:** AC1, AC4, AC7. **Tesztek:** `ocean.e2e.ts` AC1, AC4; `earth.e2e.ts`,
`loading.e2e.ts` és `smoke.e2e.ts` zöld marad.

## 5. Fejlesztői dokumentáció (angol) — kész

**Fájlok:** `docs/ocean.md` (új), `docs/earth-surface.md`, `docs/earth-assets.md`,
`docs/architecture.md`, `docs/COVERAGE.md`, `vitest.config.ts`, `README.md`.

**Kritérium:** AC8. **Teszt:** `docs.test.ts` `KAN-40 AC8`.

## Lefedettség

| AC  | Feladat | Teszt                                                       |
| --- | ------- | ----------------------------------------------------------- |
| AC1 | 1, 2, 4 | `ocean.e2e.ts` AC1; `earth-assets.test.ts` `KAN-31 AC8`     |
| AC2 | 1, 3    | `ocean.test.ts` AC2 (2 teszt); `ocean.e2e.ts` AC2 (4 teszt) |
| AC3 | 1, 3    | `ocean.e2e.ts` AC3 (3 teszt)                                |
| AC4 | 1, 4    | `ocean.e2e.ts` AC4 (6 teszt); `ocean.test.ts` AC4           |
| AC5 | 1, 3    | `ocean.test.ts` AC5 (2 teszt); `ocean.e2e.ts` AC5           |
| AC6 | 1, 3    | `ocean.e2e.ts` AC6                                          |
| AC7 | 4       | `earth.e2e.ts` `KAN-37 AC6`                                 |
| AC8 | 1, 5    | `docs.test.ts` `KAN-40 AC8`                                 |

## Graphify queries

- 2: `graphify query "loadWater loadAll assets.ts"`
- 3: `graphify explain "createEarthMaterial()"`
- 4: `graphify explain "loadUntilReady()"`
- 5: `graphify query "loadWater markFirstFrame Water layers"`
