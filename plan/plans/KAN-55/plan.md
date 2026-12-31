Spec: plan/spec/KAN-55/spec.md
Execution: inline

# KAN-55 megvalósítás: városi fények éjszaka

A végrehajtás módja és a mappa neve (az ág nevéből) a felhasználó „válaszd az ajánlott opciókat” kérése alapján dőlt el.

## Hatáselemzés (graphify)

- `src/main.ts` `start()`: **magas kockázat**, god node. Csak bővül: a réteg, a kapcsoló és egy új tesztmező.
- `createEarthMaterial()`: **magas kockázat**, 22 kapcsolat. Hívói: `createEarth()`, illetve a `quality-switch`, az
  `adaptive-quality` és az `ocean` tesztjei. Új, kikapcsolt állapotú uniformokat kap; az aláírása nem változik.
- `setMaps()`: csak a négy térképet cseréli, ezért a fények túlélik a minőségváltást.
- `src/earth/shaders/earth.frag.glsl`: minden földfelszíni teszt érinti. Kikapcsolva a kép nem változhat.
- `createEarthLoader()`: új tag, a meglévők nem változnak. A Worker már engedi a `night/lights.jpg` fájlt.
- `createDayNightPanel()`: a kódja nem változik, csak a panel HTML-je bővül. Érintett teszt: `e2e/day-night.e2e.ts`.

## Szabályok

Előbb a teszt, utána a kód. Kódmódosítás után `graphify update .`. Az új kódhoz angol komment kell, a `docs/` angol,
a játékos által látható szöveg angol. Commit csak kérésre. Ellenőrzés minden feladat végén: `npx vitest run <fájl>`
vagy `npx playwright test <fájl>`, majd `npx tsc --noEmit`, `npx eslint <fájlok>`, `npx prettier --check <fájlok>`.

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `e2e/city-lights.e2e.ts`; bővül `tests/benchmark-results.test.ts` és `tests/docs.test.ts`.
**Piros:** nincs `src/earth/cityLights.ts`, jelölőnégyzet, összehasonlító táblázat és dokumentáció. **Zöld:** AC2, AC3
a 3., AC1, AC4, AC5 a 4., AC6 az 5., AC7 a 6. feladat végén.

`e2e/city-lights.e2e.ts`:

```ts
// The lights of the cities at night (KAN-55): their picture on the globe under a moving Sun, and
// the switch in the game with and without its files. The state of the layer is tested in
// tests/city-lights.test.ts. See docs/day-night.md.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";
import { openEmptyPage } from "./water.ts";

test.use({ viewport: { width: 640, height: 360 } });

type Rgb = [number, number, number];
type Place = [lat: number, lon: number];
const full: Rgb = [255, 255, 255];
const none: Rgb = [0, 0, 0];
const budapest: Place = [47.5, 19.04];
const surfaceMask = join(
  fileURLToPath(new URL("..", import.meta.url)),
  "e2e/fixtures/earth-masks/surface-1k.png",
);

/** What to draw with one globe. */
interface Drawing {
  /** Where the Sun is overhead; two pictures for each: without and with the lights. */
  suns: Place[];
  /** The middle of the picture, seen from straight above; north is up. */
  view: Place;
  /** The cover of the whole globe, or the real mask that the test provides. */
  surface: Rgb | "1k";
  lakes?: Rgb;
  /** A city of 1 degree radius at this place; without it the whole map is white. */
  city?: Place;
  /** Degrees by which the ground leans towards the east. */
  slope?: number;
}

/** Returns the middle row (64 pixels, 5.7 degrees) of the two pictures of every Sun. */
const draw = (page: Page, drawing: Drawing) =>
  page.evaluate(
    async ({ suns, view, surface, lakes, city, slope }) => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts"],
        ...["/src/earth/dayNight.ts", "/src/earth/assets.ts"],
        "/src/earth/cityLights.ts",
      ];
      const [
        THREE,
        { createEarth },
        { createDayNight, sunDirection },
        { createEarthLoader },
        { createCityLights },
      ] = (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/dayNight.ts"),
        typeof import("../src/earth/assets.ts"),
        typeof import("../src/earth/cityLights.ts"),
      ];
      const map = (value: readonly number[], srgb = false) => {
        const data = new Uint8Array([...value, 255]);
        const texture = new THREE.DataTexture(data, 1, 1);
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      };
      /** The map of the lights: one city, or white everywhere. The first row is the south. */
      const lightMap = () => {
        const [width, height] = [2048, 1024];
        const data = new Uint8Array(width * height).fill(city ? 0 : 255);
        if (city)
          for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
              const north = ((y + 0.5) / height) * 180 - 90 - city[0];
              const east = ((x + 0.5) / width) * 360 - 180 - city[1];
              const squeezed = east * Math.cos((city[0] * Math.PI) / 180);
              if (Math.hypot(north, squeezed) < 1) data[y * width + x] = 255;
            }
        const texture = new THREE.DataTexture(
          ...([data, width, height, THREE.RedFormat] as const),
        );
        texture.needsUpdate = true;
        return texture;
      };
      const scene = new THREE.Scene();
      const day = createDayNight(scene);
      const earth = createEarth(
        {
          land: map([90, 110, 60], true),
          ocean: map([20, 60, 160], true),
          surface:
            surface === "1k"
              ? (await createEarthLoader().load("1k")).surface
              : map(surface),
          lakes: map(lakes),
        },
        1,
        day.direction,
      );
      if (slope) {
        const normal = earth.geometry.getAttribute("normal");
        const up = new THREE.Vector3();
        const north = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i < normal.count; i++) {
          up.fromBufferAttribute(normal, i);
          const east = new THREE.Vector3().crossVectors(north, up);
          if (east.lengthSq() < 1e-6) continue;
          up.addScaledVector(
            east.normalize(),
            Math.tan((slope * Math.PI) / 180),
          );
          normal.setXYZ(i, ...up.normalize().toArray());
        }
      }
      scene.add(earth);
      const lights = createCityLights(
        earth.material as import("three").ShaderMaterial,
        1,
        async () => ({ lights: lightMap() }),
      );
      const size = 64;
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(size, size);
      const camera = new THREE.OrthographicCamera(
        -0.5,
        0.5,
        0.5,
        -0.5,
        0.1,
        30,
      );
      camera.position.copy(sunDirection(...view)).multiplyScalar(20);
      camera.lookAt(0, 0, 0);
      const row = () => {
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const pixels = new Uint8Array(size * 4);
        gl.readPixels(0, size / 2, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return Array.from({ length: size }, (_, x) => [
          ...pixels.slice(x * 4, x * 4 + 3),
        ]);
      };
      const pictures: { dark: number[][]; lit: number[][] }[] = [];
      for (const sun of suns) {
        day.setSun(...sun);
        await lights.setEnabled(false);
        const dark = row();
        await lights.setEnabled(true);
        pictures.push({ dark, lit: row() });
      }
      return pictures;
    },
    {
      ...{ lakes: [0, 0, 0] as Rgb, city: undefined, slope: 0 },
      ...drawing,
    },
  );

const toLinear = (value: number) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const sum = (color: number[]) => color.reduce((a, b) => a + b, 0);
/** What the lights add to a pixel, in linear light. */
const added = (
  { dark, lit }: { dark: number[][]; lit: number[][] },
  x: number,
) => sum(lit[x].map(toLinear)) - sum(dark[x].map(toLinear));

test("AC2: the lights of Budapest rise in the dusk and fade at dawn", async ({
  page,
}) => {
  await openEmptyPage(page);
  // The way of the Sun over the equator, from noon to midnight, in steps of 2 degrees.
  const angles = Array.from({ length: 91 }, (_, i) => i * 2);
  const height = (angle: number) =>
    Math.cos((budapest[0] * Math.PI) / 180) * Math.cos((angle * Math.PI) / 180);
  const way = async (side: -1 | 1) => {
    const pictures = await draw(page, {
      suns: angles.map((angle): Place => [0, budapest[1] + side * angle]),
      ...{ view: budapest, surface: full, city: budapest },
    });
    return { pictures, light: pictures.map((picture) => added(picture, 32)) };
  };
  // The Sun sets in the west; at dawn the same places come in the opposite order.
  const dusk = await way(-1);
  const dawn = await way(1);
  for (const { pictures, light } of [dusk, dawn]) {
    const night = light.at(-1)!;
    expect(night).toBeGreaterThan(0.3);
    for (const [i, angle] of angles.entries()) {
      // Nothing by day, everything in the dark night.
      if (height(angle) > 0.05) expect(light[i], `${angle}°`).toBe(0);
      if (height(angle) < -0.16)
        expect(Math.abs(light[i] - night), `${angle}°`).toBeLessThan(0.03);
      if (i === 0) continue;
      // It only rises, without a jump.
      const step = light[i] - light[i - 1];
      expect(step, `${angle}°`).toBeGreaterThan(-0.03);
      expect(step, `${angle}°`).toBeLessThan(night * 0.4);
    }
    const between = light.filter(
      (value) => value > night * 0.02 && value < night * 0.98,
    );
    expect(between.length).toBeGreaterThanOrEqual(5);
    // The light is at Budapest and not 2 degrees next to it.
    for (const x of [8, 56]) expect(added(pictures.at(-1)!, x)).toBe(0);
  }
});

test("AC3: water has no lights, and neither has the shadow of a mountain by day", async ({
  page,
}) => {
  await openEmptyPage(page);
  const view: Place = [0, 0];
  // Dusk and midnight. The map of the lights is white everywhere.
  const night: Place[] = [
    [0, -97],
    [0, 180],
  ];
  for (const water of [
    { surface: none },
    { surface: full, lakes: full },
  ] as const)
    for (const { dark, lit } of await draw(page, {
      ...{ suns: night, view },
      ...water,
    }))
      expect(lit).toEqual(dark);

  // The ground leans to the east and the Sun is in the west, 17 degrees high.
  const [shadow, midnight] = await draw(page, {
    ...{ suns: [[0, -73], night[1]], view, surface: full, slope: 50 },
  });
  expect(sum(shadow.dark[32])).toBeLessThan(10);
  expect(shadow.lit).toEqual(shadow.dark);
  expect(added(midnight, 32)).toBeGreaterThan(0.3);

  // The real places, with the mask of the package.
  await page.route("**/1k/surface.png", (route) =>
    route.fulfill({ path: surfaceMask }),
  );
  for (const [place, isLand] of [
    [budapest, true],
    [[0, -150], false],
    [[40, -40], false],
  ] as [Place, boolean][]) {
    const [picture] = await draw(page, {
      suns: [[-place[0], place[1] + 180]],
      ...{ view: place, surface: "1k" },
    });
    if (isLand) expect(added(picture, 32)).toBeGreaterThan(0.3);
    else expect(picture.lit).toEqual(picture.dark);
  }
});

interface GameState {
  frames: number;
  bank: number;
  gameTime: number;
  cityLights: boolean;
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GameState }).__flightSmoke(),
  );
const dayButton = (page: Page) =>
  page.getByRole("button", { name: "Time of day" });
const toggle = (page: Page) =>
  page.getByRole("checkbox", { name: "City lights at night" });
const message = (page: Page) => page.locator("#city-lights-status");
const FILE = "**/night/lights.jpg";

/** Returns a white picture. Input: the page, which must be open, and the type. */
const whitePicture = async (page: Page, type: "image/jpeg" | "image/png") => {
  const data = await page.evaluate((wanted) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [16, 8];
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, 16, 8);
    return canvas.toDataURL(wanted).split(",")[1];
  }, type);
  return Buffer.from(data, "base64");
};

/** Starts the game above land everywhere, and returns the requests for night/ files. */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/night/")) requests.push(request.url());
  });
  await openEmptyPage(page);
  const land = await whitePicture(page, "image/png");
  await page.route("**/1k/surface.png", (route) =>
    route.fulfill({ contentType: "image/png", body: land }),
  );
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  return requests;
}
/** Answers the request of the lights with a white map. */
async function serveLights(page: Page) {
  const body = await whitePicture(page, "image/jpeg");
  await page.route(FILE, (route) =>
    route.fulfill({ contentType: "image/jpeg", body }),
  );
}
/** Waits until the flight has drawn some more pictures. */
async function keepFlying(page: Page) {
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 2);
}
/** Returns the average red of the picture, which the warm lights change the most. */
async function redness(page: Page) {
  await keepFlying(page);
  const picture = await page.locator("#app canvas").screenshot();
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [image.width, image.height];
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let red = 0;
    for (let i = 0; i < data.length; i += 4) red += data[i];
    return red / (data.length / 4);
  }, picture.toString("base64"));
}

test("AC1: the map is loaded once, only when switched on, and without the cities", async ({
  page,
}) => {
  await page.route("**/cities/cities.json", (route) =>
    route.fulfill({ status: 404 }),
  );
  const requests = await fly(page);
  await serveLights(page);
  // Midnight at the plane, which starts at 30° S, 26° E.
  await page.evaluate(() =>
    (
      window as unknown as { __setSun: (lat: number, lon: number) => void }
    ).__setSun(30, -154),
  );
  await dayButton(page).click();
  await expect(toggle(page)).not.toBeChecked();
  const dark = await redness(page);
  expect(requests).toEqual([]);

  await toggle(page).check();
  await expect.poll(async () => (await state(page)).cityLights).toBe(true);
  await expect(message(page)).toHaveText("");
  expect(await redness(page)).toBeGreaterThan(dark + 40);
  await toggle(page).uncheck();
  expect((await state(page)).cityLights).toBe(false);
  expect(await redness(page)).toBeLessThan(dark + 10);
  await toggle(page).check();
  await expect.poll(async () => (await state(page)).cityLights).toBe(true);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatch(/\/earth\/v1\.3\.0\/night\/lights\.jpg$/);

  // The list of the cities has really failed.
  await page.locator("#destination-open").click();
  await expect(page.locator("#destination-retry")).toBeVisible();
});

for (const [name, answer] of [
  ["missing", { status: 404 }],
  ["damaged", { contentType: "image/jpeg", body: "damaged" }],
] as const)
  test(`AC1, AC4: the flight goes on with a ${name} map of the lights`, async ({
    page,
  }) => {
    await page.route(FILE, (route) => route.fulfill(answer));
    const requests = await fly(page);
    await dayButton(page).click();
    await toggle(page).click();
    await expect(message(page)).toHaveText(
      "The city lights could not be loaded.",
    );
    await expect(toggle(page)).not.toBeChecked();
    await expect(page.locator("#error")).toBeHidden();
    await dayButton(page).click();
    const before = await state(page);
    await page.keyboard.down("a");
    await expect
      .poll(async () => (await state(page)).bank)
      .toBeGreaterThan(0.2);
    await page.keyboard.up("a");
    expect((await state(page)).gameTime).toBeGreaterThan(before.gameTime);

    // The cities do not need the lights.
    await page.locator("#destination-open").click();
    await expect(page.locator("#destination-list button")).not.toHaveCount(0);

    await page.unroute(FILE);
    await serveLights(page);
    await dayButton(page).click();
    await toggle(page).check();
    await expect.poll(async () => (await state(page)).cityLights).toBe(true);
    await expect(message(page)).toHaveText("");
    expect(requests).toHaveLength(2);
  });

test("AC5: the switch works with the keyboard", async ({ page }) => {
  await fly(page);
  await serveLights(page);
  await dayButton(page).focus();
  await page.keyboard.press("Enter");
  await toggle(page).focus();
  await page.keyboard.press("Space");
  await expect(toggle(page)).toBeChecked();
  await expect.poll(async () => (await state(page)).cityLights).toBe(true);
  await page.keyboard.press("Escape");
  await expect(toggle(page)).toBeHidden();
  await expect(dayButton(page)).toBeFocused();
  // Closing the panel does not switch the lights off.
  expect((await state(page)).cityLights).toBe(true);
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
  [568, 232],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC5: the switch can be reached on a small screen", async ({
      page,
    }) => {
      await fly(page);
      await serveLights(page);
      await dayButton(page).tap();
      const row = page.locator("label:has(#city-lights-toggle)");
      await row.scrollIntoViewIfNeeded();
      const box = (await row.boundingBox())!;
      const panel = (await page.locator("#day-night").boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y).toBeGreaterThanOrEqual(panel.y);
      expect(box.y + box.height).toBeLessThanOrEqual(panel.y + panel.height);
      expect(panel.y + panel.height).toBeLessThanOrEqual(height);
      expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
      await row.tap();
      await expect.poll(async () => (await state(page)).cityLights).toBe(true);
    });
  });
```

`tests/benchmark-results.test.ts`:

```ts
test("KAN-55 AC6: the flights with and without the city lights are compared", () => {
  assert.doesNotMatch(formatBenchmark(result), /City lights \|/);
  const flight = { ...result.flights[0], averageMs: 10, p95Ms: 12 };
  const text = formatBenchmark({
    ...result,
    flights: [
      { ...flight, cityLights: false },
      { ...flight, cityLights: true, averageMs: 11, p95Ms: 13 },
    ],
  });
  for (const row of [
    "| City lights | Flights | Average ms | P95 ms | Draw calls | Triangles |",
    "| off | 1 | 10.0 | 12.0 | 40 | 1000 |",
    "| on | 1 | 11.0 | 13.0 | 40 | 1000 |",
  ])
    assert.ok(text.includes(row), `${row} in\n${text}`);
  assert.doesNotMatch(text, /Rivers \|/);
});
```

`tests/docs.test.ts`:

```ts
test("KAN-55 AC6, AC7: the lights of the cities are documented", () => {
  const day = read("docs/day-night.md");
  for (const topic of [
    ...["## The city lights", "src/earth/cityLights.ts", "night.glsl"],
    ...["src/cityLightSwitch.ts", "createCityLights(", "setEnabled("],
    ...["City lights at night", "night/lights.jpg", "CITY_LIGHT_TWILIGHT"],
    ...["CITY_LIGHT_COLOR", "e2e/city-lights.e2e.ts", "suite=lights"],
  ])
    assert.ok(day.includes(topic), topic);
  // A sentence that was true only until this change.
  assert.doesNotMatch(day, /the cities have no lights/);
  const architecture = read("docs/architecture.md");
  for (const path of ["src/earth/cityLights.ts", "src/cityLightSwitch.ts"])
    assert.ok(architecture.includes(path), path);
  assert.ok(read("docs/earth-assets.md").includes("loadLights(options)"));
  assert.ok(read("docs/browser-tests.md").includes("city-lights.e2e.ts"));
  assert.ok(read("docs/performance.md").includes("suite=lights"));
  assert.match(
    read("docs/performance-baseline.md"),
    /## City lights\n[\s\S]*\| off +\|[\s\S]*\| on +\|/,
  );
});
```

### 2. A fénytérkép betöltése (AC1, AC4) — kész

**Fájl:** `src/earth/assets.ts`. Új `loadLights()` tag, a `loadNoise()` mintájára, de első képkocka nélkül is hívható.
A fájl neve konstans. A textúra egycsatornás és színkezelés nélküli.

**Teszt:** `tests/earth-assets.test.ts`, „KAN-55 AC1, AC4: the city lights are one separate request”: egy kérés a
`night/lights.jpg` címre, `RedFormat`, `NoColorSpace`; egyidejű hibás városlista nem állítja le; 404-re és sérült
képre `EarthAssetError` a fájl nevével. Piros: nincs `loadLights()`.

### 3. A fények a gömbön (AC2, AC3) — kész

**Fájlok:** új `src/earth/shaders/night.glsl`, `src/earth/cityLights.ts`; módosul `src/earth/shaders/earth.frag.glsl`
és `src/earth/material.ts`. A shader a lejtő árnyékolása és a napszak szorzása után adja hozzá a fényt; a súly a
helyi napmagasság és a száraz föld aránya. Bemenete nem tartalmazza a lejtőt. A réteg tölti be egyszer a térképet, és
kapcsolja az erősséget.

**Teszt:** új `tests/city-lights.test.ts`:

- „nothing is loaded until the lights are switched on”: kikapcsolva 0 hívás és 0 erősség; két egyidejű bekapcsolás
  1 hívás; utána erősség 1, a térkép ismétlődik a dátumvonalnál, az anizotrópia beállítva.
- „a failure is told, and the next attempt works”: elutasított letöltés → `false`, erősség 0; következő → `true`.
- „switching off during the download shows nothing”: a késve érkező térkép után az erősség 0; újra be → nincs új hívás.
- „a change of the quality keeps the lights”: `setMaps()` után a térkép és az erősség változatlan.

### 4. A kapcsoló a játékban (AC1, AC4, AC5) — kész

**Fájlok:** új `src/cityLightSwitch.ts`; módosul `index.html`, `src/style.css`, `src/main.ts`. A jelölőnégyzet a
HTML-ben rejtett, csak a csomagból rajzolt gömbnél jelenik meg.

**Teszt:** az AC1, AC4, AC5 böngészős tesztjei; `e2e/earth.e2e.ts` csomag nélküli buildjében a jelölőnégyzet rejtett.
Regresszió: `e2e/day-night.e2e.ts`, `e2e/city-names.e2e.ts`.

### 5. Teljesítmény-összehasonlítás (AC6) — kész

**Fájlok:** `e2e/benchmark/results.ts`, `e2e/benchmark/main.ts`. Új `suite=lights`, a `suite=rivers` mintájára: ugyanaz
az út felváltva fényekkel és nélkülük. A `view=phone` paraméterrel is fut. A mérés eredménye a dokumentációba kerül.

**Teszt:** az 1. feladat AC6 tesztje; a mérés tényleges lefuttatása asztali és telefon méretben.

### 6. Dokumentáció (AC6, AC7) — kész

**Fájlok:** `docs/day-night.md` (új fejezet), `docs/earth-assets.md`, `docs/earth-surface.md`, `docs/architecture.md`,
`docs/browser-tests.md`, `docs/performance.md`, `docs/performance-baseline.md`; a 12. feladat jelölőnégyzetei az
ötletdokumentumban a többi feladathoz hasonlóan maradnak.

**Teszt:** az 1. feladat dokumentációs tesztje.

## Lefedettség

| AC  | Feladat | Teszt                                                                                         |
| --- | ------- | --------------------------------------------------------------------------------------------- |
| AC1 | 2, 4    | `city-lights.e2e.ts` „AC1”, „AC1, AC4”; `earth-assets.test.ts` „KAN-55 AC1, AC4”              |
| AC2 | 3       | `city-lights.e2e.ts` „AC2”                                                                    |
| AC3 | 3       | `city-lights.e2e.ts` „AC3”                                                                    |
| AC4 | 2, 3, 4 | `city-lights.e2e.ts` „AC1, AC4”; `city-lights.test.ts` „a failure is told…”                   |
| AC5 | 4       | `city-lights.e2e.ts` „AC5” (billentyűzet és három kijelzőméret)                               |
| AC6 | 5, 6    | `benchmark-results.test.ts` „KAN-55 AC6”; `docs.test.ts` „KAN-55 AC6, AC7”; lefuttatott mérés |
| AC7 | 6       | `docs.test.ts` „KAN-55 AC6, AC7”                                                              |

## Graphify queries

- 2.: `graphify explain "createEarthLoader()"`
- 3.: `graphify explain "createEarthMaterial()"`, `graphify explain "createRiverLayer()"`
- 4.: `graphify explain "createRiverSwitch()"`, `graphify explain "createDayNightPanel()"`
- 5.: `graphify query "benchmark compare rivers flights"`
- 6.: `graphify query "day night documentation files"`
