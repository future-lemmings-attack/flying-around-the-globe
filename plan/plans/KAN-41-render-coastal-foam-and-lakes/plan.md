Spec: plan/spec/KAN-41-render-coastal-foam-and-lakes/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-41 megvalósítás: Render Coastal Foam and Lakes

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, a legnagyobb god node. Az első képkocka után még egy
  letöltés indul; a `loadWaves()` mellé külön függvény kerül.
- `src/earth/material.ts`, `createEarthMaterial()`: **magas kockázat**, a KAN-37, KAN-38 és KAN-40
  képei ezen múlnak. A zaj nélküli óceán nem változhat.
- `src/earth/ocean.ts`, `createOcean()`: a `start()` és a tesztek hívják; a hullámok működése marad.
- `src/earth/assets.ts`, `createEarthLoader()`: új művelet, a meglévők nem változnak.
- `e2e/loading.e2e.ts`: a pontos kéréslisták és a bitképszám egy fájllal nő.

## Szabályok

- Kódmódosítás után `graphify update .`. Előbb a teszt, utána a kód. Az új kódhoz angol komment
  kell, a `docs/` angol. Commit csak kérésre. Playwright egyszerre egy példányban fusson.

## Rögzített interfészek

| Hely                    | Név                                                            | Szerep                                                  |
| ----------------------- | -------------------------------------------------------------- | ------------------------------------------------------- |
| `src/earth/assets.ts`   | `loadNoise(options)`                                           | `{ noise, dispose }`; `markFirstFrame()` előtt elutasít |
| `src/earth/ocean.ts`    | `setNoise(noise)`, `foamTime`                                  | a hab indítása és kora másodpercben                     |
| `src/earth/material.ts` | uniformok                                                      | `noiseMap`, `foamOffset`, `foamStrength`                |
| `src/earth/material.ts` | `FOAM_STRENGTH`, `LAKE_GLINT_STRENGTH`, `LAKE_GLINT_SHARPNESS` | a kinézet hangolása                                     |
| `src/earth/ocean.ts`    | `FOAM_SIZE`, `FOAM_VELOCITY`                                   | a zaj mérete és mozgása                                 |
| `__flightSmoke()`       | `foamTime`                                                     | ennyi másodperce látszik a hab, 0, ha nincs             |

## 1. AC-tesztek — kész

**Fájlok:** `e2e/foam.e2e.ts` (új), `e2e/water.ts` (új, az `ocean.e2e.ts` rajzoló segédfüggvényei),
`e2e/ocean.e2e.ts`, `e2e/loading.e2e.ts`, `tests/ocean.test.ts`, `tests/earth-assets.test.ts`,
`tests/docs.test.ts`. **Kritériumok:** AC1–AC7.

**Piros:** a `foam.e2e.ts` minden tesztje és a négy új Vitest-teszt, mert nincs `setNoise()`,
`loadNoise()` és leírás. **Kezdettől zöld őr:** `earth.e2e.ts` `KAN-37 AC6` (AC6).

**A követelmény miatt módosul:** a `KAN-40` tesztje eddig azt is kérte, hogy a tó ne csillanjon; ez
kikerül. A késői kérések listája a `noise.png` fájllal bővül.

**Ellenőrzés:** `npx vitest run ocean docs earth-assets`, `npx playwright test foam.e2e`.

### `e2e/foam.e2e.ts`

```ts
// The foam at the shores of the ocean and the glint of the lakes (KAN-41): their picture on
// an empty page, and the late loading of the noise in the game. See docs/ocean.md.
import { fileURLToPath } from "node:url";
import { expect, test, type Page, type Route } from "@playwright/test";
import { startGame } from "./startGame.ts";
import {
  brightness,
  difference,
  draw,
  expectFlying,
  ocean,
  openEmptyPage,
  state,
  type Cover,
  type Shot,
} from "./water.ts";

test.use({ viewport: { width: 640, height: 360 } });

const pacific: Shot["at"] = [5, -150];
/** Real maps: the green channel of 1K and the lakes of 4K. */
const realCover: Cover = { surface: "1k", lakes: "4k" };

/** Opens the empty page and serves the two real masks of the tests. */
async function openWithRealMasks(page: Page) {
  await openEmptyPage(page);
  for (const [url, file] of [
    ["**/1k/surface.png", "surface-1k.png"],
    ["**/4k/lakes.png", "lakes-4k.png"],
  ])
    await page.route(url, (route) =>
      route.fulfill({
        path: fileURLToPath(
          new URL(`fixtures/earth-masks/${file}`, import.meta.url),
        ),
      }),
    );
}

/** Returns a picture with the noise and one without it. */
async function withAndWithoutNoise(
  page: Page,
  cover: Cover,
  at: Shot["at"],
  extent?: number,
) {
  const shots = [{ at, time: 3 }];
  const [foam] = await draw(page, { cover, noise: true, shots, extent });
  const [plain] = await draw(page, { cover, shots, extent });
  return { foam, plain, gain: brightness(foam) - brightness(plain) };
}

test("AC1: the foam gets weaker away from the shore and is zero on open water", async ({
  page,
}) => {
  await openEmptyPage(page);
  const gains: number[] = [];
  for (const green of [10, 90, 170, 255]) {
    const cover: Cover = { surface: [0, green, 0], lakes: [0, 0, 0] };
    const { foam, plain, gain } = await withAndWithoutNoise(
      page,
      cover,
      pacific,
    );
    gains.push(gain);
    if (green === 255) expect(difference(foam, plain)).toBe(0);
  }
  expect(gains[0]).toBeGreaterThan(15);
  expect(gains[1]).toBeLessThan(gains[0]);
  expect(gains[2]).toBeLessThan(gains[1]);
  expect(gains[2]).toBeGreaterThan(0);
});

test("AC1: at a real shore only the side of the ocean has foam", async ({
  page,
}) => {
  await openWithRealMasks(page);
  // From the Atlantic to the land at 30 degrees south. The noise of the test has stripes;
  // this shore is not in the gap between two of them.
  const at = (lon: number) =>
    withAndWithoutNoise(page, realCover, [-30, lon], 0.05);
  expect((await at(17)).gain).toBeGreaterThan(5);
  for (const lon of [12, 19]) {
    const { foam, plain } = await at(lon);
    expect(difference(foam, plain), `${lon}`).toBe(0);
  }
});

test("AC1: the noise breaks up the foam, which moves", async ({ page }) => {
  await openEmptyPage(page);
  const [first, second] = await draw(page, {
    cover: { surface: [0, 60, 0], lakes: [0, 0, 0] },
    noise: true,
    shots: [3, 4].map((time) => ({ at: pacific, time })),
  });
  const reds = first.filter((_, i) => i % 4 === 0);
  expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(20);
  expect(difference(first, second)).toBeGreaterThan(5);
});

for (const [name, at] of [
  ["Balaton", [46.98, 18.06]],
  ["Lake Victoria", [-1, 33]],
  ["Lake Superior", [47.7, -87.5]],
] as [string, Shot["at"]][])
  test(`AC2: ${name} glints softly and has no foam`, async ({ page }) => {
    await openWithRealMasks(page);
    /** Returns how much brighter the place is from the side that mirrors the light. */
    const glint = async (cover: Cover | "ocean", extent: number) => {
      const [mirrored, behind] = await draw(page, {
        cover,
        layers: [],
        extent,
        shots: [30, -30].map((tilt) => ({ at, time: 3, tilt })),
      });
      return brightness(mirrored) - brightness(behind);
    };
    const lake = await glint(realCover, 0.002);
    expect(lake).toBeGreaterThan(3);
    expect(lake).toBeLessThan((await glint("ocean", 0.002)) / 2);

    // The lake and its shores, about 1.7 degrees in every direction.
    const { foam, plain } = await withAndWithoutNoise(page, realCover, at, 0.3);
    expect(difference(foam, plain)).toBe(0);
  });

test("AC2: the glint of a lake sparkles with the waves", async ({ page }) => {
  await openEmptyPage(page);
  const [first, second] = await draw(page, {
    cover: "lake",
    layers: ["a", "b"],
    shots: [3, 3.5].map((time) => ({ at: pacific, time })),
  });
  expect(difference(first, second)).toBeGreaterThan(2);
});

test("AC5: without the waves and the noise the water keeps its colours", async ({
  page,
}) => {
  await openEmptyPage(page);
  const shots = [{ at: pacific, time: 0, tilt: 30 }];
  /** Checks that every pixel has the given colour. */
  const expectColor = (picture: number[], color: readonly number[]) => {
    for (let i = 0; i < picture.length; i++)
      if (i % 4 < 3)
        expect(Math.abs(picture[i] - color[i % 4])).toBeLessThanOrEqual(2);
  };
  // The green channel of this ocean is 0, as at the shore.
  for (const noise of [false, true])
    expectColor((await draw(page, { cover: "ocean", noise, shots }))[0], ocean);
  const [lake] = await draw(page, { cover: "lake", shots });
  expectColor(lake, [0x2f, 0x7f, 0xb5]);
});

test("AC3: a late noise delays neither the flight nor the waves", async ({
  page,
}) => {
  const held: Route[] = [];
  await page.route("**/noise.png", (route) => void held.push(route));
  await startGame(page);
  await expect.poll(() => held.length).toBe(1);
  await expectFlying(page);
  await expect
    .poll(async () => (await state(page))!.waterTime)
    .toBeGreaterThan(0);
  expect((await state(page))!.foamTime).toBe(0);
  await held[0].continue();
  await expect
    .poll(async () => (await state(page))!.foamTime)
    .toBeGreaterThan(0);
  expect(held).toHaveLength(1);
});

for (const [problem, answer] of [
  ["is missing", (route: Route) => route.fulfill({ status: 404 })],
  ["breaks off", (route: Route) => route.abort()],
] as const)
  test(`AC4: the flight and the waves go on if the noise ${problem}`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let asked = 0;
    await page.route("**/noise.png", (route) => {
      asked++;
      return answer(route);
    });
    await startGame(page);
    await expect.poll(() => asked).toBe(1);
    await expectFlying(page);
    await expect
      .poll(async () => (await state(page))!.waterTime)
      .toBeGreaterThan(0);
    expect((await state(page))!.foamTime).toBe(0);
    expect(errors).toEqual([]);
  });

test("AC4: the foam appears without the waves", async ({ page }) => {
  await page.route("**/wave-a.png", (route) => route.fulfill({ status: 404 }));
  await startGame(page);
  await expect
    .poll(async () => (await state(page))?.foamTime ?? 0)
    .toBeGreaterThan(0);
  expect((await state(page))!.waterTime).toBe(0);
});
```

### `e2e/water.ts`

```ts
// Shared by the browser tests of the water: draws the globe on an empty page, and reads the
// state of the flying game.
import { expect, type Page } from "@playwright/test";

export type Rgb = [number, number, number];
const land: Rgb = [160, 120, 80];
export const ocean: Rgb = [20, 60, 160];
const none: Rgb = [0, 0, 0];
const full: Rgb = [255, 255, 255];
/** A map is one colour, or a level that the game's loader downloads. */
type Level = "1k" | "2k" | "4k";
export interface Cover {
  surface: Rgb | Level;
  lakes: Rgb | Level;
}
/** What covers the whole globe. */
const covers: Record<string, Cover> = {
  ocean: { surface: none, lakes: none },
  land: { surface: full, lakes: none },
  lake: { surface: full, lakes: full },
};

/** One picture. The camera looks at the place from the given direction. */
export interface Shot {
  at: [lat: number, lon: number];
  /** Seconds after the waves were set; the shots are in the order of time. */
  time: number;
  /** Degrees between the camera and straight up, towards the shadows. */
  tilt?: number;
}
export interface Scenery {
  cover: "ocean" | "land" | "lake" | Cover;
  /** The layers that have a pattern; the others are flat. Undefined: no textures. */
  layers?: ("a" | "b")[];
  /** Whether the noise of the foam has arrived; it has a pattern. */
  noise?: boolean;
  shots: Shot[];
  /** Half of the width of the picture in scene units. */
  extent?: number;
}

/** Opens an empty page that has the same origin as the game. */
export async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

/** Draws the shots with one globe. Returns the colours of each, 32 × 32 pixels. */
export const draw = (page: Page, scenery: Scenery) =>
  page.evaluate(
    async ({ layers, noise, shots, extent = 0.3, maps }) => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts", "/src/earth/ocean.ts"],
        ...["/src/flight.ts", "/src/shadows.ts", "/src/earth/assets.ts"],
      ];
      const [
        THREE,
        { createEarth },
        { createOcean },
        { latLonToVector },
        { calculateShadowOffset },
        { createEarthLoader },
      ] = (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/ocean.ts"),
        typeof import("../src/flight.ts"),
        typeof import("../src/shadows.ts"),
        typeof import("../src/earth/assets.ts"),
      ];
      const color = (value: readonly number[], srgb: boolean) => {
        const data = new Uint8Array([...value, 255]);
        const texture = new THREE.DataTexture(data, 1, 1);
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      };
      /** One of the two masks: a colour, or the file of a level. */
      const mask = async (name: "surface" | "lakes") => {
        const value = maps[name];
        return typeof value === "string"
          ? (await createEarthLoader().load(value))[name]
          : color(value, false);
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
          surface: await mask("surface"),
          lakes: await mask("lakes"),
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
      // The red channel of the round hills is as good as a real noise.
      if (noise) water.setNoise(wave(true));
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
    {
      ...scenery,
      maps: {
        land,
        ocean,
        ...(typeof scenery.cover === "string"
          ? covers[scenery.cover]
          : scenery.cover),
      },
    },
  );
/** Returns the largest difference of two pictures, from 0 to 255. */
export const difference = (a: number[], b: number[]) =>
  a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
/** Returns the average of the red, green and blue of a picture. */
export const brightness = (picture: number[]) =>
  picture.reduce((sum, value, i) => sum + (i % 4 < 3 ? value : 0), 0) /
  ((picture.length / 4) * 3);

interface WaterState {
  frames: number;
  gameTime: number;
  bank: number;
  /** Seconds since the water moves; 0 if it is static. */
  waterTime: number;
  /** Seconds since the foam is visible; 0 without its noise. */
  foamTime: number;
}
export const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => WaterState }
      ).__flightSmoke?.() ?? null,
  );
/** Checks that the time goes on and that the A key turns the plane. */
export async function expectFlying(page: Page) {
  const before = (await state(page))!.gameTime;
  await page.keyboard.down("a");
  await expect.poll(async () => (await state(page))!.bank).toBeGreaterThan(0.2);
  await page.keyboard.up("a");
  expect((await state(page))!.gameTime).toBeGreaterThan(before);
  await expect(page.locator("#error")).toBeHidden();
}
```

### Változások a meglévő tesztekben

```diff
diff --git a/e2e/loading.e2e.ts b/e2e/loading.e2e.ts
index 843bdf7..7c2013a 100644
--- a/e2e/loading.e2e.ts
+++ b/e2e/loading.e2e.ts
@@ -48,4 +48,6 @@ const startFiles = (resolution: string) => [

-/** The files that are requested once, after the first playable frame (KAN-40). */
-const waveFiles = ["/earth/v1.3.0/wave-a.png", "/earth/v1.3.0/wave-b.png"];
+/** The files that are requested once, after the first playable frame (KAN-40, KAN-41). */
+const waterFiles = ["wave-a.png", "wave-b.png", "noise.png"].map(
+  (name) => `/earth/v1.3.0/${name}`,
+);

@@ -938,3 +940,3 @@ test("KAN-36 AC3: a retry uses the same addresses and starts the flight", async
     .poll(() => earth().sort())
-    .toEqual([...first, ...waveFiles.map((path) => baseURL + path)]);
+    .toEqual([...first, ...waterFiles.map((path) => baseURL + path)].sort());
   expect(urls.filter((url) => new URL(url).origin !== baseURL)).toEqual([]);
@@ -1020,4 +1022,4 @@ test("KAN-36 AC4: an old attempt leaves no count, texture or second loop", async
   await expect(loading(page)).toBeHidden();
-  // The globe keeps the four maps of the successful attempt and the two waves.
-  await expect.poll(open).toBe(4 + waveFiles.length);
+  // The globe keeps the four maps of the successful attempt and the three of the water.
+  await expect.poll(open).toBe(4 + waterFiles.length);
 });
@@ -1432,3 +1434,5 @@ for (const name of levelNames)
     expect(await magentaShare(page)).toBeGreaterThan(0.3);
-    await expect.poll(() => requests.sort()).toEqual([...files, ...waveFiles]);
+    await expect
+      .poll(() => requests.sort())
+      .toEqual([...files, ...waterFiles].sort());
     expect(errors).toEqual([]);
diff --git a/e2e/ocean.e2e.ts b/e2e/ocean.e2e.ts
index c8d7090..5f9bfd4 100644
--- a/e2e/ocean.e2e.ts
+++ b/e2e/ocean.e2e.ts
@@ -2,4 +2,14 @@
 // docs/ocean.md.
-import { expect, test, type Page, type Route } from "@playwright/test";
+import { expect, test, type Route } from "@playwright/test";
 import { startGame } from "./startGame.ts";
+import {
+  brightness,
+  difference,
+  draw,
+  expectFlying,
+  ocean,
+  openEmptyPage,
+  state,
+  type Shot,
+} from "./water.ts";

@@ -7,141 +17,2 @@ test.use({ viewport: { width: 640, height: 360 } });

-type Rgb = [number, number, number];
-const land: Rgb = [160, 120, 80];
-const ocean: Rgb = [20, 60, 160];
-const none: Rgb = [0, 0, 0];
-const full: Rgb = [255, 255, 255];
-/** What covers the whole globe. */
-const covers = {
-  ocean: { surface: none, lakes: none },
-  land: { surface: full, lakes: none },
-  lake: { surface: full, lakes: full },
-} as const;
-
-/** One picture. The camera looks at the place from the given direction. */
-interface Shot {
-  at: [lat: number, lon: number];
-  /** Seconds after the waves were set; the shots are in the order of time. */
-  time: number;
-  /** Degrees between the camera and straight up, towards the shadows. */
-  tilt?: number;
-}
-interface Scenery {
-  cover: keyof typeof covers;
-  /** The layers that have a pattern; the others are flat. Undefined: no textures. */
-  layers?: ("a" | "b")[];
-  shots: Shot[];
-  /** Half of the width of the picture in scene units. */
-  extent?: number;
-}
-
-/** Opens an empty page that has the same origin as the game. */
-async function openEmptyPage(page: Page) {
-  await page.route("**/empty.html", (route) =>
-    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
-  );
-  await page.goto("/empty.html");
-}
-
-/** Draws the shots with one globe. Returns the colours of each, 32 × 32 pixels. */
-const draw = (page: Page, scenery: Scenery) =>
-  page.evaluate(
-    async ({ layers, shots, extent = 0.3, maps }) => {
-      const paths = [
-        ...["/@id/three", "/src/earth/createEarth.ts", "/src/earth/ocean.ts"],
-        ...["/src/flight.ts", "/src/shadows.ts"],
-      ];
-      const [
-        THREE,
-        { createEarth },
-        { createOcean },
-        { latLonToVector },
-        { calculateShadowOffset },
-      ] = (await Promise.all(paths.map((path) => import(path)))) as [
-        typeof import("three"),
-        typeof import("../src/earth/createEarth.ts"),
-        typeof import("../src/earth/ocean.ts"),
-        typeof import("../src/flight.ts"),
-        typeof import("../src/shadows.ts"),
-      ];
-      const color = (value: readonly number[], srgb: boolean) => {
-        const data = new Uint8Array([...value, 255]);
-        const texture = new THREE.DataTexture(data, 1, 1);
-        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
-        texture.needsUpdate = true;
-        return texture;
-      };
-      /** A normal map: round hills, or flat water. */
-      const wave = (pattern: boolean) => {
-        const width = 32;
-        const data = new Uint8Array(width * width * 4).fill(255);
-        for (let i = 0; i < width * width; i++) {
-          const x = ((i % width) / width) * 2 * Math.PI;
-          const y = (Math.floor(i / width) / width) * 2 * Math.PI;
-          data[i * 4] = pattern ? 128 + 60 * Math.sin(2 * x) : 128;
-          data[i * 4 + 1] = pattern ? 128 + 60 * Math.sin(2 * y) : 128;
-        }
-        const texture = new THREE.DataTexture(data, width, width);
-        texture.magFilter = texture.minFilter = THREE.LinearFilter;
-        texture.needsUpdate = true;
-        return texture;
-      };
-      const earth = createEarth(
-        {
-          land: color(maps.land, true),
-          ocean: color(maps.ocean, true),
-          surface: color(maps.surface, false),
-          lakes: color(maps.lakes, false),
-        },
-        1,
-      );
-      const water = createOcean(
-        earth.material as import("three").ShaderMaterial,
-      );
-      if (layers)
-        water.setWaves({
-          waveA: wave(layers.includes("a")),
-          waveB: wave(layers.includes("b")),
-        });
-      const scene = new THREE.Scene();
-      scene.add(earth);
-      const size = 32;
-      const renderer = new THREE.WebGLRenderer();
-      renderer.setSize(size, size);
-      let now = 0;
-      return shots.map(({ at: [lat, lon], time, tilt = 0 }) => {
-        water.update(time - now);
-        now = time;
-        const up = latLonToVector(
-          THREE.MathUtils.degToRad(lat),
-          THREE.MathUtils.degToRad(lon),
-        );
-        const toShadow = calculateShadowOffset(up, 1).normalize();
-        const angle = THREE.MathUtils.degToRad(tilt);
-        const camera = new THREE.OrthographicCamera(
-          ...([-extent, extent, extent, -extent, 0.1, 30] as const),
-        );
-        camera.position
-          .copy(up)
-          .multiplyScalar(10)
-          .addScaledVector(up, 5 * Math.cos(angle))
-          .addScaledVector(toShadow, 5 * Math.sin(angle));
-        camera.up.copy(toShadow);
-        camera.lookAt(up.clone().multiplyScalar(10));
-        renderer.render(scene, camera);
-        const gl = renderer.getContext();
-        const pixels = new Uint8Array(size * size * 4);
-        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
-        return [...pixels];
-      });
-    },
-    { ...scenery, maps: { land, ocean, ...covers[scenery.cover] } },
-  );
-/** Returns the largest difference of two pictures, from 0 to 255. */
-const difference = (a: number[], b: number[]) =>
-  a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
-/** Returns the average of the red, green and blue of a picture. */
-const brightness = (picture: number[]) =>
-  picture.reduce((sum, value, i) => sum + (i % 4 < 3 ? value : 0), 0) /
-  ((picture.length / 4) * 3);
-
 const pacific: Shot["at"] = [5, -150];
@@ -160,17 +31,17 @@ for (const layer of ["a", "b"] as const)

-for (const cover of ["land", "lake"] as const)
-  test(`AC2, AC3: the ${cover} neither moves nor glints`, async ({ page }) => {
-    await openEmptyPage(page);
-    const [first, second, tilted] = await draw(page, {
-      cover,
-      layers: ["a", "b"],
-      shots: [
-        { at: pacific, time: 3 },
-        { at: pacific, time: 4 },
-        { at: pacific, time: 4, tilt: 30 },
-      ],
-    });
-    expect(difference(first, second)).toBe(0);
-    expect(difference(first, tilted)).toBeLessThanOrEqual(1);
+// The glint of the lakes is checked by foam.e2e.ts (KAN-41).
+test("AC2, AC3: the land neither moves nor glints", async ({ page }) => {
+  await openEmptyPage(page);
+  const [first, second, tilted] = await draw(page, {
+    cover: "land",
+    layers: ["a", "b"],
+    shots: [
+      { at: pacific, time: 3 },
+      { at: pacific, time: 4 },
+      { at: pacific, time: 4, tilt: 30 },
+    ],
   });
+  expect(difference(first, second)).toBe(0);
+  expect(difference(first, tilted)).toBeLessThanOrEqual(1);
+});

@@ -249,26 +120,2 @@ test("AC6: the waves continue across the date line and at the poles", async ({

-interface WaterState {
-  frames: number;
-  gameTime: number;
-  bank: number;
-  /** Seconds since the water moves; 0 if it is static. */
-  waterTime: number;
-}
-const state = (page: Page) =>
-  page.evaluate(
-    () =>
-      (
-        window as unknown as { __flightSmoke?: () => WaterState }
-      ).__flightSmoke?.() ?? null,
-  );
-/** Checks that the time goes on and that the A key turns the plane. */
-async function expectFlying(page: Page) {
-  const before = (await state(page))!.gameTime;
-  await page.keyboard.down("a");
-  await expect.poll(async () => (await state(page))!.bank).toBeGreaterThan(0.2);
-  await page.keyboard.up("a");
-  expect((await state(page))!.gameTime).toBeGreaterThan(before);
-  await expect(page.locator("#error")).toBeHidden();
-}
-
 test("AC1: the waves are requested only when the plane can be controlled", async ({
@@ -337,2 +184,4 @@ test("AC1: the waves are requested only when the plane can be controlled", async
     { name: "wave-b.png", ...ready },
+    // The foam does not wait for the waves (KAN-41).
+    { name: "noise.png", ...ready },
   ]);
diff --git a/tests/docs.test.ts b/tests/docs.test.ts
index c44ec25..9d82a18 100644
--- a/tests/docs.test.ts
+++ b/tests/docs.test.ts
@@ -144 +144,12 @@ test("KAN-40 AC8: the moving water is documented", () => {
 });
+
+test("KAN-41 AC7: the foam and the glint of the lakes are documented", () => {
+  const ocean = read("docs/ocean.md");
+  for (const topic of [
+    ...["foam.glsl", "setNoise()", "loadNoise()", "foamTime", "green channel"],
+    ...["FOAM_STRENGTH", "FOAM_SIZE", "LAKE_GLINT_STRENGTH"],
+  ])
+    assert.ok(ocean.includes(topic), topic);
+  assert.doesNotMatch(ocean, /is not downloaded/);
+  assert.doesNotMatch(read("docs/earth-assets.md"), /is not requested yet/);
+});
diff --git a/tests/earth-assets.test.ts b/tests/earth-assets.test.ts
index ed01a31..49e9195 100644
--- a/tests/earth-assets.test.ts
+++ b/tests/earth-assets.test.ts
@@ -756,3 +756,3 @@ test("KAN-31 AC8: the water layers wait for the first playable frame", async ()
     browser.requests.slice(5).map(({ url }) => url),
-    // noise.png is not used yet, so it is not downloaded (KAN-40).
+    // The noise has its own operation, see KAN-41 AC3.
     ["wave-a.png", "wave-b.png"].map((file) => prefix + file),
@@ -763,2 +763,28 @@ test("KAN-31 AC8: the water layers wait for the first playable frame", async ()

+test("KAN-41 AC3, AC4: the noise waits for the first frame and fails alone", async () => {
+  const { createEarthLoader, EarthAssetError } = await loaderModule();
+  const browser = fakeBrowser();
+  const loader = createEarthLoader({ source: "local" });
+  assert.match(String(await rejection(loader.loadNoise())), /first frame/i);
+  assert.equal(browser.requests.length, 0);
+
+  loader.markFirstFrame();
+  const loading = loader.loadNoise();
+  assert.deepEqual(
+    browser.requests.map(({ url }) => url),
+    [`${prefix}noise.png`],
+  );
+  browser.respondAll();
+  const { noise } = await loading;
+  assert.equal(noise.colorSpace, NoColorSpace);
+
+  // A failed noise does not stop the waves that are loading at the same time.
+  const water = loader.loadWater();
+  const failure = rejection(loader.loadNoise());
+  browser.requests.at(-1)!.respond(404, "missing");
+  assert.ok((await failure) instanceof EarthAssetError);
+  browser.respondAll();
+  assert.ok((await water).waveB instanceof Texture);
+});
+
 test("KAN-31 AC9: optional layers, the manifest and licences are not requested", async () => {
diff --git a/tests/ocean.test.ts b/tests/ocean.test.ts
index 02a3f01..ce8f94c 100644
--- a/tests/ocean.test.ts
+++ b/tests/ocean.test.ts
@@ -90 +90,39 @@ test("AC5: the waves appear gradually in two seconds", () => {
 });
+
+// --- KAN-41: the foam ---
+
+test("KAN-41 AC3: the foam appears gradually in two seconds and moves", () => {
+  const material = newMaterial();
+  const ocean = createOcean(material);
+  const noise = new Texture();
+  ocean.update(5);
+  assert.equal(ocean.foamTime, 0);
+  assert.equal(material.uniforms.foamStrength.value, 0);
+  ocean.setNoise(noise);
+  assert.equal(material.uniforms.noiseMap.value, noise);
+  assert.deepEqual(
+    [noise.wrapS, noise.wrapT],
+    [RepeatWrapping, RepeatWrapping],
+  );
+  assert.equal(material.uniforms.foamStrength.value, 0);
+  ocean.update(1);
+  assert.equal(material.uniforms.foamStrength.value, 0.5);
+  const offset = material.uniforms.foamOffset.value as Vector2;
+  assert.ok(offset.length() > 0);
+  ocean.update(1);
+  assert.equal(material.uniforms.foamStrength.value, 1);
+  ocean.update(5000);
+  assert.equal(material.uniforms.foamStrength.value, 1);
+  assert.ok(Math.abs(offset.x) < 1 && Math.abs(offset.y) < 1);
+});
+
+test("KAN-41 AC4: the foam and the waves do not need each other", () => {
+  const foamOnly = createOcean(newMaterial());
+  foamOnly.setNoise(new Texture());
+  foamOnly.update(1);
+  assert.deepEqual([foamOnly.time, foamOnly.foamTime], [0, 1]);
+  const wavesOnly = createOcean(newMaterial());
+  wavesOnly.setWaves(newWaves());
+  wavesOnly.update(1);
+  assert.deepEqual([wavesOnly.time, wavesOnly.foamTime], [1, 0]);
+});
```

## 2. A zajtérkép betöltése — kész

**Fájl:** `src/earth/assets.ts`. Új, a hullámoktól független művelet egyetlen fájllal.

**Kritériumok:** AC3, AC4. **Teszt:** `earth-assets.test.ts` `KAN-41 AC3, AC4`.

## 3. A hab és a tavi csillanás (magas kockázat) — kész

**Fájlok:** `src/earth/shaders/foam.glsl` (új), `src/earth/shaders/ocean.glsl`,
`src/earth/shaders/earth.frag.glsl`, `src/earth/ocean.ts`, `src/earth/material.ts`.

**Változás:** a hab a zöld csatornából és a zajból számolt fedettség, amely csak az óceán színét
módosítja, a szárazföld és a tavak bekeverése előtt. A tavak színéhez a hullámok normálvektorából
számolt, gyengébb és szélesebb csillanás adódik.

**Kritériumok:** AC1, AC2, AC5. **Tesztek:** `foam.e2e.ts` AC1, AC2, AC5; `ocean.test.ts` `KAN-41`; az
`ocean.e2e.ts`, `earth.e2e.ts` és `terrain.e2e.ts` zöld marad.

## 4. Bekötés a játékba (magas kockázat) — kész

**Fájl:** `src/main.ts`. A két letöltés egyszerre indul, a hibájuk egymástól független figyelmeztetés.

**Kritériumok:** AC3, AC4, AC6. **Tesztek:** `foam.e2e.ts` AC3, AC4; `ocean.e2e.ts`, `loading.e2e.ts`,
`smoke.e2e.ts` és `earth.e2e.ts` zöld marad.

## 5. Fejlesztői dokumentáció (angol) — kész

**Fájlok:** `docs/ocean.md`, `docs/earth-assets.md`, `docs/earth-surface.md`, `docs/architecture.md`,
`docs/browser-tests.md`, `README.md`. **Kritérium:** AC7. **Teszt:** `docs.test.ts` `KAN-41 AC7`.

## Lefedettség

| AC  | Feladat | Teszt                                                                                                |
| --- | ------- | ---------------------------------------------------------------------------------------------------- |
| AC1 | 1, 3    | `foam.e2e.ts` AC1 (3 teszt)                                                                          |
| AC2 | 1, 3    | `foam.e2e.ts` AC2 (4 teszt)                                                                          |
| AC3 | 1, 2, 4 | `foam.e2e.ts` AC3; `ocean.e2e.ts` AC1; `ocean.test.ts` `KAN-41 AC3`; `earth-assets.test.ts` `KAN-41` |
| AC4 | 1, 2, 4 | `foam.e2e.ts` AC4 (3 teszt); `ocean.test.ts` `KAN-41 AC4`                                            |
| AC5 | 1, 3    | `foam.e2e.ts` AC5; `ocean.e2e.ts` AC5                                                                |
| AC6 | 4       | `earth.e2e.ts` `KAN-37 AC6`                                                                          |
| AC7 | 1, 5    | `docs.test.ts` `KAN-41 AC7`                                                                          |

## Graphify queries

- 2: `graphify explain "createEarthLoader()"`
- 3: `graphify explain "createOcean()"`, `graphify explain "createEarthMaterial()"`
- 4: `graphify explain "loadWaves()"`
- 5: `graphify query "ocean waves glint shoreline surface green channel noise"`
