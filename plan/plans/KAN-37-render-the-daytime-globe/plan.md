Spec: plan/spec/KAN-37-render-the-daytime-globe/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-37 megvalósítás: Render the Daytime Globe

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, a legnagyobb god node. Csak a gömb
  létrehozása és a smoke-állapot változik, a repülés, a felhők és az árnyékok nem.
- `src/main.ts`, `loadStartupFiles()` és `loadUntilReady()`: **magas kockázat**. A
  visszatérési értékük változik, egyetlen hívási láncuk a `start()`.
- `src/earth/assets.ts`, `createEarthLoader()`: csak megjegyzés változik.
- Az új `createEarth()` egyetlen használója a `start()`. A gömb sugara és felosztása
  (`RADIUS`, 96 × 64) marad, mert az árnyékok ehhez igazodnak.
- `e2e/loading.e2e.ts`: kilenc meglévő teszt vár `earth.png`-t a csomag mellett. Ezek
  módosulnak, a KAN-36 AC7 tesztjét a KAN-37 AC6 váltja ki.

## Szabályok

- Kódkeresés előtt `graphify query`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Az új kódhoz angol komment kell (cél,
  bemenet, visszatérési érték).
- A `docs/` angol. Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Rögzített interfészek

| Hely                       | Név                             | Szerep                                                                    |
| -------------------------- | ------------------------------- | ------------------------------------------------------------------------- |
| `src/earth/createEarth.ts` | `createEarth(maps, anisotropy)` | `land`, `ocean`, `surface`, `lakes` textúrából a jelenethez adható gömb   |
| `src/earth/material.ts`    | `LAKE_COLOR`                    | a tókék, sRGB, `0xRRGGBB` szám; kiinduló érték: `0x2f7fb5`                |
| `__flightSmoke()`          | `globe`                         | `"1k"`, `"2k"`, `"4k"` vagy `"earth.png"`: miből készült a kirajzolt gömb |

## A tesztek előzetes próbája

Az alábbi AC-tesztek egy eldobható másolatban, próbamegvalósítással már lefutottak:

- A mostani kódon pirosak, kivéve a két őrtesztet (AC6, a buildes AC7).
  A próbával mind zöld, kivéve az AC8-at, mert dokumentáció nem készült.
- Két szándékos hibát elkapnak: a vízszintes ismétlés hiányát (AC4) és a küszöbölt
  tófedettséget (AC2).
- A többi böngészős tesztből az `aircraft.e2e.ts` AC24 egyszer elbukott a párhuzamos
  futásban, külön futtatva négyszer zöld volt. Valószínűleg terhelés alatti ingadozás; a
  záró ellenőrzésnél figyelni kell.

## 1. AC-tesztek — kész

**Fájlok:** `e2e/earth.e2e.ts` (új), `e2e/magenta.ts` (új), `e2e/loading.e2e.ts`,
`tests/earth-assets.test.ts`, `tests/docs.test.ts`, `e2e/fixtures/earth-masks/` (új):

- `lakes-4k.png` és `surface-1k.png`: a csomag `4k/lakes.png` és `1k/surface.png` fájljának
  változatlan másolata;
- `LICENSE`: a csomag licencének másolata;
- `README.md` (angol): eredet, verzió, hash, felhasználás.

**Változás:** a lenti kód kerül be.

**Kritériumok:** AC1–AC8. **Piros:** az `earth.e2e.ts` AC1–AC4 tesztjei (hiányzó modul), a
KAN-37 AC5, az átírt betöltési tesztek és az AC8. Az AC7 Vitest-tesztje a tesztmaszkok
bemásolásáig piros. **Kezdettől zöld őr:** AC6 és a buildes AC7.

**Ellenőrzés:** `npx playwright test e2e/earth.e2e.ts`,
`npx playwright test e2e/loading.e2e.ts`,
`npx vitest run tests/earth-assets.test.ts tests/docs.test.ts`, `npx eslint tests e2e`.
A `npm run typecheck` a 2. feladatig a két hiányzó modul miatt hibás.

### `e2e/magenta.ts`

```ts
// Shared by the browser tests that check which picture the globe shows: the test replaces
// it with magenta, a colour that nothing else in the game has.
import type { Page } from "@playwright/test";

/** Returns a small magenta PNG file. Input: an open page, which draws it. */
export async function magentaPicture(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#f0f";
    context.fillRect(0, 0, 4, 4);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return { contentType: "image/png", body: Buffer.from(data, "base64") };
}

/** Returns the share of the magenta pixels on the screen, between 0 and 1. */
export async function magentaShare(page: Page) {
  const screenshot = (await page.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const { width, height } = image;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 240 && pixels[i + 1] < 15 && pixels[i + 2] > 240) count++;
    return count / (width * height);
  }, screenshot);
}
```

### `e2e/earth.e2e.ts`

```ts
// The globe made of the Earth maps: colours, geography, the seam at the date line, and
// the build without the Earth package. The drawing tests need no game: they import
// createEarth() on an empty page. See docs/earth-surface.md.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { magentaPicture, magentaShare } from "./magenta.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
/** Two unchanged maps of the real package; the sample package has only tiny ones. */
const masks = join(root, "e2e/fixtures/earth-masks");
/** The developer's copy of the whole package; CI does not have it. */
const realPackage = join(root, "local-assets/earth-v1.3.0");
const sizes = { "1k": 1024, "2k": 2048, "4k": 4096 } as const;
type Level = keyof typeof sizes;
type Rgb = [number, number, number];
type MapName = "land" | "ocean" | "surface" | "lakes";

/** What to draw. A map is one colour, or a level that the game's loader downloads. */
interface Drawing {
  maps: Record<MapName, Rgb | Level>;
  /** Places in the middle of a small square picture: latitude and longitude. */
  points: [lat: number, lon: number][];
  /** Half of the width of the picture, in scene units; the radius is 10. */
  extent?: number;
}

const land: Rgb = [200, 120, 40];
const ocean: Rgb = [20, 60, 160];
const places = {
  balaton: [46.98, 18.06],
  balatonLand: [46.2, 17.7],
  victoria: [-1, 33],
  victoriaLand: [-1, 30.5],
  superior: [47.7, -87.5],
  superiorLand: [49.5, -87.5],
  budapest: [47.5, 19.04],
  start: [-30, 26],
  pacific: [0, -150],
} as const satisfies Record<string, [number, number]>;

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

/**
 * Draws every point with a new globe and a new renderer, so each picture is a first frame.
 * Input: the page and the drawing.
 * Returns the middle pixel of each picture, how many pixels show the background, and the
 * lake colour of the game.
 */
function draw(page: Page, drawing: Drawing) {
  return page.evaluate(async ({ maps, points, extent = 0.002 }) => {
    const paths = [
      ...["/@id/three", "/src/earth/createEarth.ts", "/src/earth/material.ts"],
      ...["/src/earth/assets.ts", "/src/flight.ts"],
    ];
    const [THREE, { createEarth }, { LAKE_COLOR }, assets, { latLonToVector }] =
      (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/material.ts"),
        typeof import("../src/earth/assets.ts"),
        typeof import("../src/flight.ts"),
      ];
    const size = 32;
    const middles: number[][] = [];
    let background = 0;
    for (const [lat, lon] of points) {
      const textures = {} as Record<MapName, import("three").Texture>;
      for (const name of Object.keys(maps) as MapName[]) {
        const map = maps[name];
        if (typeof map === "string") {
          textures[name] = (await assets.createEarthLoader().load(map))[name];
          continue;
        }
        textures[name] = new THREE.DataTexture(
          new Uint8Array([...map, 255]),
          1,
          1,
        );
        if (name === "land" || name === "ocean")
          textures[name].colorSpace = THREE.SRGBColorSpace;
        textures[name].needsUpdate = true;
      }
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(size, size);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xff00ff);
      scene.add(createEarth(textures, 1));
      const camera = new THREE.OrthographicCamera(
        ...([-extent, extent, extent, -extent, 1, 30] as const),
      );
      camera.position
        .copy(
          latLonToVector(
            THREE.MathUtils.degToRad(lat),
            THREE.MathUtils.degToRad(lon),
          ),
        )
        .multiplyScalar(20);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const pixels = new Uint8Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const middle = (size * (size / 2) + size / 2) * 4;
      middles.push([...pixels.slice(middle, middle + 3)]);
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 250 && pixels[i + 1] < 5 && pixels[i + 2] > 250)
          background++;
      renderer.dispose();
      renderer.forceContextLoss();
    }
    return {
      middles,
      background,
      lake: new THREE.Color(LAKE_COLOR)
        .toArray()
        .map((_, i) => (LAKE_COLOR >> (16 - 8 * i)) & 255) as Rgb,
    };
  }, drawing);
}

/** Mixes two sRGB colours in linear light, like the shader. The share belongs to b. */
function mix(a: Rgb, b: Rgb, share: number): Rgb {
  const toLinear = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const toSrgb = (c: number) =>
    255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  return a.map((value, i) =>
    toSrgb(toLinear(value) * (1 - share) + toLinear(b[i]) * share),
  ) as Rgb;
}
/** Returns the largest difference of the channels. */
const difference = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

test("KAN-37 AC1: the red channel of the surface mixes land and ocean", async ({
  page,
}) => {
  await openEmptyPage(page);
  for (const [surface, share] of [
    [[255, 0, 0], 1],
    [[0, 0, 0], 0],
    [[128, 0, 0], 128 / 255],
    // Green and blue are the shore distance and the depth: they must not matter.
    [[128, 255, 255], 128 / 255],
    [[0, 255, 255], 0],
  ] as [Rgb, number][]) {
    const maps = { land, ocean, surface, lakes: [0, 0, 0] as Rgb };
    const { middles } = await draw(page, { maps, points: [places.start] });
    expect(
      difference(middles[0], mix(ocean, land, share)),
      `surface ${surface}: ${middles[0]}`,
    ).toBeLessThanOrEqual(2);
  }
});

test("KAN-37 AC2: the lake cover of 116/255 at the Balaton is kept", async ({
  page,
}) => {
  await openEmptyPage(page);
  await page.route("**/4k/lakes.png", (route) =>
    route.fulfill({ path: join(masks, "lakes-4k.png") }),
  );
  // The value that the game's own loader decodes from the real 4K mask.
  const mask = await page.evaluate(async () => {
    const path = "/src/earth/assets.ts";
    const { createEarthLoader } = (await import(
      path
    )) as typeof import("../src/earth/assets.ts");
    const { lakes, surface } = await createEarthLoader().load("4k");
    const bitmap = lakes.image as ImageBitmap;
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    // The first row of a loaded map is the south.
    const x = Math.floor(((17.72 + 180) / 360) * bitmap.width);
    const y = Math.floor(((46.84 + 90) / 180) * bitmap.height);
    return {
      width: bitmap.width,
      cover: context.getImageData(x, y, 1, 1).data[0],
      colorSpaces: [lakes.colorSpace, surface.colorSpace],
    };
  });
  expect(mask).toEqual({ width: 4096, cover: 116, colorSpaces: ["", ""] });

  // The shader keeps the partial cover: no threshold, no colour conversion.
  const colors: number[][] = [];
  for (const cover of [0, 116, 255]) {
    const lakes: Rgb = [cover, cover, cover];
    const maps = { land, ocean, surface: [255, 0, 0] as Rgb, lakes };
    const { middles, lake } = await draw(page, {
      maps,
      points: [places.start],
    });
    expect(
      difference(middles[0], mix(land, lake, cover / 255)),
      `cover ${cover}: ${middles[0]}`,
    ).toBeLessThanOrEqual(2);
    colors.push(middles[0]);
  }
  expect(difference(colors[1], colors[0])).toBeGreaterThan(10);
  expect(difference(colors[1], colors[2])).toBeGreaterThan(10);
});

test("KAN-37 AC3: the real 4K mask puts the three lakes in their places", async ({
  page,
}) => {
  await openEmptyPage(page);
  await page.route("**/4k/lakes.png", (route) =>
    route.fulfill({ path: join(masks, "lakes-4k.png") }),
  );
  const { middles, lake } = await draw(page, {
    maps: { land, ocean, surface: [255, 0, 0], lakes: "4k" },
    points: [
      ...[places.balaton, places.victoria, places.superior],
      ...[places.balatonLand, places.victoriaLand, places.superiorLand],
    ],
  });
  for (const [i, color] of middles.entries()) {
    const [expected, other] = i < 3 ? [lake, land] : [land, lake];
    expect(difference(color, expected), `point ${i}: ${color}`).toBeLessThan(
      difference(color, other) / 2,
    );
  }
});

for (const level of Object.keys(sizes) as Level[])
  test(`KAN-37 AC3: the lakes stand out on the first frame of the real ${level} maps`, async ({
    page,
  }, testInfo) => {
    test.skip(!existsSync(realPackage), "The Earth package is not installed.");
    await openEmptyPage(page);
    await page.route(/\/earth\/v[^/]+\/(1k|2k|4k)\//, (route) => {
      const [, path] = route
        .request()
        .url()
        .split(/\/earth\/v[^/]+\//);
      return route.fulfill({ path: join(realPackage, path) });
    });
    const maps = { land: level, ocean: level, surface: level, lakes: level };
    const names = ["victoria", "superior"] as (
      "balaton" | "victoria" | "superior"
    )[];
    // At 1K the Balaton is only two pale pixels.
    if (level !== "1k") names.push("balaton");
    const { middles, lake } = await draw(page, {
      maps,
      points: names.flatMap((name) => [places[name], places[`${name}Land`]]),
    });
    await testInfo.attach("colors", {
      body: JSON.stringify({ names, middles, lake }),
    });
    for (const [i, name] of names.entries()) {
      const [water, shore] = [middles[2 * i], middles[2 * i + 1]];
      // Bluer than the shore, and clearly different from it.
      const blue = ([r, , b]: number[]) => b - r;
      expect(
        blue(water) - blue(shore),
        `${name}: ${water} | ${shore}`,
      ).toBeGreaterThan(40);
    }
  });

test("KAN-37 AC4: Budapest and the start are land, the Pacific is ocean", async ({
  page,
}) => {
  await openEmptyPage(page);
  await page.route("**/1k/surface.png", (route) =>
    route.fulfill({ path: join(masks, "surface-1k.png") }),
  );
  const { middles } = await draw(page, {
    maps: { land, ocean, surface: "1k", lakes: [0, 0, 0] },
    points: [places.budapest, places.start, places.pacific],
  });
  for (const [i, expected] of [land, land, ocean].entries())
    expect(
      difference(middles[i], expected),
      `point ${i}: ${middles[i]}`,
    ).toBeLessThanOrEqual(2);
});

test("KAN-37 AC4: there is no gap or step at the date line", async ({
  page,
}) => {
  await openEmptyPage(page);
  const maps = {
    land,
    ocean,
    surface: [255, 0, 0] as Rgb,
    lakes: [0, 0, 0] as Rgb,
  };
  // Both sides of 180° from pole to pole; the background would shine through a gap.
  const points: Drawing["points"] = [];
  for (let lat = -90; lat <= 90; lat += 15) points.push([lat, 180]);
  const { background } = await draw(page, { maps, points, extent: 0.5 });
  expect(background).toBe(0);

  // A coarse land map that is continuous around the Earth and steep at the date line.
  const row = await page.evaluate(async () => {
    const paths = ["/@id/three", "/src/earth/createEarth.ts"];
    const [THREE, { createEarth }] = (await Promise.all(
      paths.map((path) => import(path)),
    )) as [
      typeof import("three"),
      typeof import("../src/earth/createEarth.ts"),
    ];
    const columns = 16;
    /** Creates a map with one row. Input: the grey value of a column. */
    const map = (value: (column: number) => number) => {
      const data = new Uint8Array(columns * 4).fill(255);
      for (let x = 0; x < columns; x++) data.fill(value(x), x * 4, x * 4 + 3);
      const texture = new THREE.DataTexture(data, columns, 1);
      texture.magFilter = texture.minFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      return texture;
    };
    const wave = map(
      (x) => 128 + 100 * Math.sin(((x + 0.5) / columns) * 2 * Math.PI),
    );
    const size = 256;
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(size, size);
    const scene = new THREE.Scene();
    scene.add(
      createEarth(
        {
          land: wave,
          ocean: wave,
          surface: map(() => 255),
          lakes: map(() => 0),
        },
        1,
      ),
    );
    const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 1, 30);
    // The date line is at -X and in the middle of the picture.
    camera.position.set(-20, 0, 0);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const pixels = new Uint8Array(size * 4);
    gl.readPixels(0, size / 2, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return Array.from({ length: size }, (_, x) => pixels[x * 4]);
  });
  const steps = row.slice(1).map((value, x) => Math.abs(value - row[x]));
  const seam = steps.splice(row.length / 2 - 4, 8);
  expect(Math.max(...row) - Math.min(...row)).toBeGreaterThan(50);
  expect(Math.max(...seam)).toBeLessThanOrEqual(Math.max(...steps) + 1);
});

test.describe("the build without the Earth package", () => {
  let dist = "";
  test.beforeAll(() => {
    dist = mkdtempSync(join(tmpdir(), "earth-picture-"));
    const env: NodeJS.ProcessEnv = { ...process.env };
    // Playwright may set it, and it would turn on the development code.
    delete env.NODE_ENV;
    execFileSync(
      process.execPath,
      [
        ...[join(root, "node_modules/vite/bin/vite.js"), "build"],
        ...["--outDir", dist, "--emptyOutDir"],
      ],
      { cwd: root, env: { ...env, VITE_EARTH_ASSET_SOURCE: "local" } },
    );
  });
  test.afterAll(() => rmSync(dist, { recursive: true, force: true }));

  test("KAN-37 AC6: it flies with earth.png, and a failure can be retried", async ({
    page,
    baseURL,
  }) => {
    const requests: string[] = [];
    let fail = true;
    await openEmptyPage(page);
    const picture = await magentaPicture(page);
    // The built files take the place of the test server.
    await page.route(`${baseURL}/**`, (route) => {
      const { pathname } = new URL(route.request().url());
      requests.push(pathname);
      if (pathname === "/earth.png")
        return route.fulfill(fail ? { status: 500 } : picture);
      const file = join(dist, pathname === "/" ? "index.html" : pathname);
      return existsSync(file)
        ? route.fulfill({ path: file })
        : route.fulfill({ status: 404 });
    });
    await page.goto("/");
    await page.getByRole("radio", { name: /– 1K/ }).check();
    await page.getByRole("button", { name: "Start flight" }).click();
    await expect(page.locator("#loading").getByRole("status")).toHaveText(
      "Loading failed Could not load earth.png (HTTP 500).",
    );
    fail = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.locator("#speed")).toBeVisible();
    await expect(page.locator("#loading")).toBeHidden();
    // The globe shows the picture.
    expect(await magentaShare(page)).toBeGreaterThan(0.3);
    expect(requests.filter((path) => path === "/earth.png")).toHaveLength(2);
    expect(requests.filter((path) => path.startsWith("/earth/"))).toEqual([]);
  });

  test("KAN-37 AC7: it does not contain the test masks", () => {
    const names = readdirSync(masks).filter((name) => name.endsWith(".png"));
    expect(names).toHaveLength(2);
    const built = readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => readFileSync(join(entry.parentPath, entry.name)));
    for (const name of names) {
      const mask = readFileSync(join(masks, name));
      expect(
        built.some((file) => file.equals(mask)),
        name,
      ).toBe(false);
    }
  });
});
```

### `e2e/loading.e2e.ts` (módosítás)

```diff
@@ -1,5 +1,6 @@
 // The quality screen before the flight and the graphics probe behind it.
 import { expect, test, type Page, type Route } from "@playwright/test";
+import { magentaPicture, magentaShare } from "./magenta.ts";

 test.use({ viewport: { width: 800, height: 600 } });

@@ -37,9 +38,8 @@
   return requests;
 }

-/** Returns the sorted requests of a start: the package files and the drawn picture. */
+/** Returns the sorted requests of a start: the five package files, without earth.png. */
 const startFiles = (resolution: string) => [
-  "/earth.png",
   ...["lakes.png", "land.webp", "ocean.webp", "surface.png"].map(
     (name) => `/earth/v1.3.0/${resolution}/${name}`,
   ),
@@ -703,7 +703,6 @@
   await openGated(page);
   await expect(startButton(page)).toBeVisible();
   const maps = await holdRequests(page, /\/earth\/v/);
-  const picture = await holdRequests(page, /\/earth\.png/);
   await level(page, "2K").check();
   await holdFrames(page);
   await page.evaluate(() => {
@@ -711,13 +710,12 @@
   });
   await startButton(page).click();
   await expect.poll(() => maps.length).toBe(5);
-  await expect.poll(() => picture.length).toBe(1);
-  for (const route of maps) await route.continue();
-  // The surface cannot be prepared until its picture arrives.
+  for (const route of maps.slice(1)) await route.continue();
+  // The surface cannot be prepared until the last file arrives.
   await expect(status(page)).toHaveText(
-    "Loading the Earth… 2K · 5 of 5 files ready",
+    "Loading the Earth… 2K · 4 of 5 files ready",
   );
-  await picture[0].continue();
+  await maps[0].continue();
   await expect(status(page)).toHaveText(
     "Getting ready for takeoff… 2K · 5 of 5 files ready",
   );
@@ -809,9 +807,7 @@
       moment === "download" ? await holdRequests(page, /\/earth\/v/) : [];
     await level(page, "1K").check();
     await holdFrames(page);
-    const picture = page.waitForResponse(/\/earth\.png/);
     await startButton(page).click();
-    await (await picture).finished();
     if (moment === "download") await expect.poll(() => maps.length).toBe(5);
     else await expect.poll(() => queued(page)).toBe(1);

@@ -978,8 +974,8 @@
   await openGated(page);
   const lakes = await holdRequests(page, /\/lakes\.png/);
   await startWith(page, "1K");
-  // Three maps and earth.png have arrived and are being decoded.
-  await expect.poll(held).toBe(4);
+  // Three maps have arrived and are being decoded.
+  await expect.poll(held).toBe(3);
   await lakes[0].fulfill({ status: 404 });
   await expect(retryButton(page)).toBeVisible();

@@ -993,8 +989,7 @@
     spied.__held = undefined;
     for (const release of finish) release();
   });
-  // Only earth.png of the new attempt may stay open.
-  await expect.poll(open).toBe(1);
+  await expect.poll(open).toBe(0);
   await expect(status(page)).toHaveText(
     "Loading the Earth… 1K · 0 of 5 files ready",
   );
@@ -1018,31 +1013,8 @@
     expect(await queued(page)).toBe(1);
   }
   await expect(loading(page)).toBeHidden();
-  expect(await open()).toBe(0);
-});
-
-test("KAN-36 AC7: a failed earth.png stops the package and can be retried", async ({
-  page,
-}) => {
-  await openGated(page);
-  const maps = await holdRequests(page, /\/earth\/v/);
-  const picture = await holdRequests(page, /\/earth\.png/);
-  const cancelled: string[] = [];
-  page.on("requestfailed", (request) => {
-    if (request.url().includes("/earth/v")) cancelled.push(request.url());
-  });
-  await startWith(page, "1K");
-  await expect.poll(() => maps.length).toBe(5);
-  await expect.poll(() => picture.length).toBe(1);
-  await picture[0].fulfill({ status: 500 });
-  await expect(status(page)).toHaveText(
-    "Loading failed Could not load earth.png (HTTP 500).",
-  );
-  await expect.poll(() => cancelled.length).toBe(5);
-  await page.unroute(/\/earth\/v/);
-  await page.unroute(/\/earth\.png/);
-  await retryButton(page).click();
-  await expect(page.locator("#speed")).toBeVisible();
+  // The globe keeps the four maps of the successful attempt.
+  expect(await open()).toBe(4);
 });

 test("KAN-36 AC8: a graphics failure replaces the retry", async ({ page }) => {
@@ -1303,7 +1275,7 @@
 }) => {
   let requested = false;
   // The answer never arrives.
-  await page.route("**/earth.png", () => {
+  await page.route("**/land.webp", () => {
     requested = true;
   });
   await openSaved(page, "1k");
@@ -1416,3 +1388,41 @@
     expect(title.y).toBeGreaterThanOrEqual(button.y + button.height);
     await expect(retryButton(page)).toBeInViewport({ ratio: 1 });
   });
+
+// --- KAN-37: the globe of the maps ends the loading ---
+
+for (const name of levelNames)
+  test(`KAN-37 AC5: the first frame of the ${name} globe ends the loading`, async ({
+    page,
+  }) => {
+    const errors: string[] = [];
+    page.on("console", (message) => {
+      if (message.type() === "error") errors.push(message.text());
+    });
+    page.on("pageerror", (error) => errors.push(error.message));
+    await openGated(page);
+    const requests = earthRequests(page);
+    // Magenta maps show that the package is really drawn.
+    const picture = await magentaPicture(page);
+    await page.route(/\/(land|ocean)\.webp/, (route) => route.fulfill(picture));
+    await startWith(page, name);
+    await holdFrames(page);
+    await expect.poll(() => queued(page)).toBe(1);
+    await expect(status(page)).toContainText(`${name} · 5 of 5 files ready`);
+    await expect(loading(page)).toBeVisible();
+    expect((await flight(page))?.frames).toBe(0);
+
+    await drawFrame(page);
+    await expect(loading(page)).toBeHidden();
+    expect((await flight(page))?.frames).toBe(1);
+    const globe = await page.evaluate(
+      () =>
+        (
+          window as unknown as { __flightSmoke: () => { globe: string } }
+        ).__flightSmoke().globe,
+    );
+    expect(globe).toBe(name.toLowerCase());
+    expect(await magentaShare(page)).toBeGreaterThan(0.3);
+    expect(requests.sort()).toEqual(startFiles(name.toLowerCase()));
+    expect(errors).toEqual([]);
+  });
```

### `tests/earth-assets.test.ts` vége

Új importok: `createHash` (`node:crypto`), `existsSync` (`node:fs`).

```ts
// --- KAN-37: the two real masks of the browser tests ---

test("KAN-37 AC7: the test masks are unchanged files of the locked package", () => {
  // Copied from the manifest of this version; see docs/earth-surface.md.
  const masks = {
    "lakes-4k.png": [
      "4k/lakes.png",
      "d0863ce92c7fb143b05d71f2c30f7ed72f3651c6653aee226b46df892a320874",
    ],
    "surface-1k.png": [
      "1k/surface.png",
      "f124e4aae3cf2265a61396a3fb61bbbfc9530388c987c087d725d9ab39ab0103",
    ],
  };
  const folder = join(root, "e2e/fixtures/earth-masks");
  const lock = JSON.parse(
    readFileSync(join(root, "earth-assets.lock.json"), "utf8"),
  ) as { version: string };
  assert.equal(lock.version, "v1.3.0", "replace the masks and their hashes");
  for (const [name, [, hash]] of Object.entries(masks))
    assert.equal(
      createHash("sha256")
        .update(readFileSync(join(folder, name)))
        .digest("hex"),
      hash,
      name,
    );
  assert.match(
    readFileSync(join(folder, "LICENSE"), "utf8"),
    /MIT License[\s\S]*Sebastian Lague/,
  );
  const readme = readFileSync(join(folder, "README.md"), "utf8");
  for (const [name, [source]] of Object.entries(masks))
    assert.ok(readme.includes(name) && readme.includes(source), name);

  // The developer's own package, if there is one, must have the same hashes.
  const manifest = join(
    root,
    `local-assets/earth-${lock.version}/manifest.json`,
  );
  if (!existsSync(manifest)) return;
  const { files } = JSON.parse(readFileSync(manifest, "utf8")) as {
    files: { path: string; sha256: string }[];
  };
  for (const [source, hash] of Object.values(masks))
    assert.equal(files.find(({ path }) => path === source)?.sha256, hash);
});
```

### `tests/docs.test.ts` vége

```ts
test("KAN-37 AC8: the globe of the maps is documented", () => {
  const surface = read("docs/earth-surface.md");
  for (const topic of [
    ...["createEarth()", "earth.vert.glsl", "earth.frag.glsl", "surface.png"],
    ...["lakes.png", "LAKE_COLOR", "linear", "sRGB", "date line"],
    ...["earth.png", "e2e/fixtures/earth-masks", "SHA-256"],
  ])
    assert.ok(surface.includes(topic), topic);
  assert.doesNotMatch(surface, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/earth-surface.md)"));
  const architecture = read("docs/architecture.md");
  for (const file of ["src/earth/createEarth.ts", "src/earth/material.ts"])
    assert.ok(architecture.includes(file), file);
  // Sentences that were true only until this change.
  assert.doesNotMatch(
    ["architecture", "earth-assets", "graphics-quality", "loading-screen"]
      .map((name) => read(`docs/${name}.md`))
      .join("\n"),
    /still drawn from `earth\.png`|no visible effect yet|uses only `earth\.png` yet|\(KAN-37\)/,
  );
});
```

## 2. Az anyag és a gömb — kész

**Fájlok (új):** `src/earth/material.ts`, `src/earth/createEarth.ts`,
`src/earth/shaders/earth.vert.glsl`, `src/earth/shaders/earth.frag.glsl`.

**Változás:**

- A csúcspont-shader átadja az UV-t. A képpont-shader a spec képletével kever, a surface
  és a lakes vörös csatornájával, küszöb nélkül, majd a Three.js színtér-átalakítását hívja.
- A `material.ts` a GLSL-fájlokat Vite `?raw` importtal olvassa. Mind a négy textúrán
  vízszintes ismétlést és anizotrópiát állít, a színterükhöz nem nyúl. A tókék lineáris
  értékként kerül a shaderbe.
- A `createEarth()` a mostani gömbfelosztással adja vissza a gömböt.

**Kritériumok:** AC1–AC4. **Tesztek:** az `earth.e2e.ts` AC1–AC4 tesztjei zöldek. Külön
egységteszt nem kell: a modulokban nincs WebGL nélkül vizsgálható döntés.

**Ellenőrzés:** `npx playwright test e2e/earth.e2e.ts -g "AC[1-4]"`, `npm run typecheck`,
`npx eslint src e2e`, `npx prettier --check src e2e`.

## 3. Bekötés az indulásba (magas kockázat) — kész

**Fájlok:** `src/main.ts`; `src/earth/assets.ts` (csak a `loadPicture()` megjegyzése).

**Változás:**

- A `loadStartupFiles()` csomaggal csak az öt fájlt tölti be, és a rétegeket megtartja.
  Csomag nélkül csak az `earth.png`-t. A két ágat a visszatérési érték különbözteti meg.
  Egy próbálkozásban már csak egy művelet fut, ezért a páros takarítás kikerül; a hibás
  próbálkozást a betöltő takarítja, és a `failure` jelzés továbbra is leállítja.
- A `start()` csomaggal a `createEarth()` gömbjét, csomag nélkül a mostani, világosított
  `earth.png` gömböt adja a jelenethez. Az utóbbi külön függvénybe kerül.
- A betöltési állapotok sorrendje és felirata nem változik.
- A `__flightSmoke()` megkapja a `globe` mezőt.

**Kritériumok:** AC5, AC6. **Tesztek:** a KAN-37 AC5 három esete, az AC6, valamint az
átírt KAN-33, KAN-34, KAN-35 és KAN-36 tesztek.

**Ellenőrzés:** `npx playwright test e2e/loading.e2e.ts e2e/earth.e2e.ts e2e/smoke.e2e.ts`,
`npx vitest run tests/earth-assets.test.ts tests/deployment-workflow.test.ts`,
`npm run build`, `npm run lint`.

## 4. Dokumentáció — kész

**Fájlok (angolul):**

- `docs/earth-surface.md` (új): fájlok, keverés, színterek, `LAKE_COLOR`, dátumválasztó, az
  `earth.png` megmaradó szerepe, a tesztmaszkok és cseréjük csomagváltáskor.
- `docs/architecture.md`: modultábla, az indulás 5. és 6. lépése.
- `docs/earth-assets.md`: bevezető, `loadPicture()`, csomagváltás lépései.
- `docs/loading-screen.md`: a `load` és a `surface` lépés, „The Earth package”.
- `docs/graphics-quality.md`: a szint már látszik; az `earth.png` nem töltődik le mellette.
- `docs/browser-tests.md`: új fájlok, a `globe` mező, a valódi csomagot igénylő tesztek.
- `README.md`: hivatkozás az új dokumentumra.

**Kritérium:** AC8. **Teszt:** `tests/docs.test.ts` „KAN-37 AC8: …” piros, majd zöld.

**Ellenőrzés:** `npx vitest run tests/docs.test.ts tests/earth-assets.test.ts`,
`npm run format:check`.

## 5. Záró ellenőrzés — kész

**Változás:** kód nem változik, legfeljebb a `LAKE_COLOR` finomhangolása.

- Automatikus: `npm run check:earth`, `npx vitest run tests/earth-assets.test.ts
tests/docs.test.ts tests/deployment-workflow.test.ts`, `npm run typecheck`,
  `npm run lint`, `npm run format:check`, `npm run build`, a 3. feladat böngészős tesztjei
  és `graphify update .`. A teljes készletet a CI futtatja.
- Az AC3 három valódi csomagos tesztje helyben nem maradhat ki (`skipped`).
- Képernyőképek a valódi csomaggal, 1K, 2K és 4K felbontásban, a játék kameramagasságából:
  Balaton, Viktória-tó, Felső-tó, kezdőpont, dátumválasztó. A repón kívülre készülnek, és
  a fejlesztő is megnézi őket, mert a felismerhetőség és a tókék szemmel ítélhető meg.

**Kritériumok:** AC1–AC8. **Tesztek:** az összes KAN-37 teszt.

## Lefedettség

| Kritérium | Feladat | Teszt                                                                               |
| --------- | ------- | ----------------------------------------------------------------------------------- |
| AC1       | 1, 2    | `earth.e2e.ts` „KAN-37 AC1: …”                                                      |
| AC2       | 1, 2    | `earth.e2e.ts` „KAN-37 AC2: …”                                                      |
| AC3       | 1, 2, 5 | `earth.e2e.ts` „KAN-37 AC3: …” (CI: 1; valódi csomaggal, helyben: 3); képernyőképek |
| AC4       | 1, 2, 5 | `earth.e2e.ts` „KAN-37 AC4: …” (2 teszt)                                            |
| AC5       | 1, 3    | `loading.e2e.ts` „KAN-37 AC5: …” (3 szint)                                          |
| AC6       | 1, 3    | `earth.e2e.ts` „KAN-37 AC6: …”                                                      |
| AC7       | 1       | `earth-assets.test.ts` „KAN-37 AC7: …”; `earth.e2e.ts` „KAN-37 AC7: …”              |
| AC8       | 1, 4    | `docs.test.ts` „KAN-37 AC8: …”                                                      |

## Graphify queries

- 1. feladat: `graphify query "startFiles earthRequests openGated holdRequests"`,
     `graphify query "earth-assets.e2e.ts smoke.e2e.ts playwright.config.ts"`
- 2. feladat: `graphify explain "latLonToVector()"`, `graphify explain "RADIUS"`
- 3. feladat: `graphify query "loadStartupFiles loadUntilReady hasEarthPackage"`,
     `graphify explain "createEarthLoader()"`
- 4. feladat: `graphify query "The Earth package The browser loader Loading screen"`
- 5. feladat: `graphify path "loadStartupFiles()" "createEarthLoader()"`
