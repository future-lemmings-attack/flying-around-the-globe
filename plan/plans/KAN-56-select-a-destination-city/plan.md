Spec: plan/spec/KAN-56-select-a-destination-city/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-56 megvalósítás: Select a Destination City

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, a legnagyobb god node. A betöltőt már a `start()` hozza
  létre, mert a városlista is ezt használja; az első képkocka után bekötődik a panel. A KAN-40 ága
  ugyanígy emeli ki a betöltőt, ezért az összeolvasztáskor itt ütközés várható.
- `src/earth/assets.ts`, `createEarthLoader()`: új művelet; a közös `loadFiles()` a városlistát is
  feldolgozza, a meglévő fájlok kezelése nem változik.
- `src/scale.ts`: **magas kockázat**, sok modul használja. Egy új konstans kerül bele.
- `src/input.ts`: nem változik; a panel nem engedi tovább a saját `keydown` eseményeit.

## Szabályok

- Kódmódosítás után `graphify update .`. Előbb a teszt, utána a kód. Az új kódhoz angol komment
  kell, a `docs/` és a játékos szövegei angolok. Commit csak kérésre. Playwright egyszerre egy példányban.

## Rögzített interfészek

| Hely                       | Név                                                      | Szerep                                                 |
| -------------------------- | -------------------------------------------------------- | ------------------------------------------------------ |
| `src/earth/cities.ts`      | `City`, `parseCities(data)`                              | egy város; az ellenőrzött lista vagy hiba              |
| `src/earth/cities.ts`      | `searchCities(cities, query)`, `cityLabels(cities)`      | találatok sorrendben; felirat `id` szerint             |
| `src/earth/destination.ts` | `createDestination(scene, surfaceRadius)`                | `setCities()`, `select(id)`, `city`, `position`, `pin` |
| `src/earth/assets.ts`      | `loadCities(options)`                                    | az ellenőrzött városlista                              |
| `src/destinationPanel.ts`  | `createDestinationPanel(destination, load, focusSearch)` | a gomb és a panel                                      |
| `src/scale.ts`             | `PIN_HEIGHT`                                             | a gombostű magassága                                   |
| `index.html`               | `#destination-open`, `#destination`                      | a gomb és a panel                                      |
| `__flightSmoke()`          | `destination`                                            | `{ id, position }` vagy `null`                         |

## 1. AC-tesztek — kész

**Fájlok:** `tests/cities.test.ts` (új), `e2e/destination.e2e.ts` (új), `tests/earth-assets.test.ts`,
`tests/docs.test.ts`, `e2e/earth.e2e.ts`. **Kritériumok:** AC1–AC10.

**Piros:** mindegyik új teszt, mert a modulok, a gomb és a leírás hiányzik. **Kezdettől zöld őr:** az
`earth.e2e.ts` `KAN-37 AC6` kiegészítése (AC9), mert gomb még sehol nincs.

**Ellenőrzés:** `npx vitest run cities docs earth-assets`, `npx playwright test destination.e2e`.

### `tests/cities.test.ts`

```ts
// The list of the cities and the selected destination (KAN-56). The panel is checked by
// e2e/destination.e2e.ts. See docs/destination.md.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import {
  AmbientLight,
  DirectionalLight,
  Light,
  Mesh,
  Raycaster,
  Scene,
  Vector3,
} from "three";
import {
  cityLabels,
  parseCities,
  searchCities,
  type City,
} from "../src/earth/cities.ts";
import { createDestination } from "../src/earth/destination.ts";
import { createGlobeGeometry, raiseTerrain } from "../src/earth/terrain.ts";

const city = (
  id: string,
  name: string,
  country: string | null,
  lat: number,
  lon: number,
): City => ({ id, name, country, lat, lon });
const budapest = city("1", "Budapest", "HU", 47.501952, 19.081375);
const sydney = city("2", "Sydney", "AU", -33.918065, 151.183234);
const osaka = city("3", "Ōsaka", "JP", 34.75, 135.460145);
const copenhagen = city("4", "København", "DK", 55.678564, 12.563486);
const suzhouA = city("5", "Suzhou", "CN", 31.304874, 120.595);
const suzhouB = city("6", "Suzhou", "CN", 33.636332, 116.978866);
const birminghamUk = city("7", "Birmingham", "GB", 52.47, -1.91);
const birminghamUs = city("8", "Birmingham", "US", 33.53, -86.82);
/** Two places of the real list have no country. */
const pristina = city("9", "Pristina", null, 42.66671, 21.165984);
const cities = [
  ...[budapest, sydney, osaka, copenhagen, suzhouA, suzhouB],
  ...[birminghamUk, birminghamUs],
];

test("AC2: the pin stands on the terrain at the latitude and the longitude", () => {
  // Heights that differ from place to place.
  const samples = Uint16Array.from(
    { length: 513 * 257 },
    (_, i) => ((i % 513) % 512) * 60 + Math.floor(i / 513) * 100,
  );
  const geometry = createGlobeGeometry();
  const surfaceRadius = raiseTerrain(geometry, samples);
  const globe = new Mesh(geometry);
  const scene = new Scene();
  const destination = createDestination(scene, surfaceRadius);
  for (const { id, lat, lon } of [budapest, sydney]) {
    destination.setCities(cities);
    destination.select(id);
    const { position } = destination;
    assert.ok(position);
    // The globe itself tells which place of the maps is there.
    const direction = position.clone().normalize();
    const [hit] = new Raycaster(
      direction.clone().multiplyScalar(20),
      direction.clone().negate(),
    ).intersectObject(globe);
    assert.ok(Math.abs(hit.uv!.x * 360 - 180 - lon) < 0.05, `${hit.uv!.x}`);
    assert.ok(Math.abs(hit.uv!.y * 180 - 90 - lat) < 0.05, `${hit.uv!.y}`);
    assert.ok(Math.abs(hit.point.length() - position.length()) < 1e-3);
    // The pin is drawn there and points away from the Earth.
    assert.equal(destination.pin.visible, true);
    assert.ok(destination.pin.position.distanceTo(position) < 1e-9);
    const up = new Vector3(0, 1, 0).applyQuaternion(destination.pin.quaternion);
    assert.ok(up.angleTo(direction) < 1e-6);
  }
});

test("AC3: the selection moves by id and can be cleared", () => {
  const scene = new Scene();
  const destination = createDestination(scene, () => 10);
  assert.equal(destination.city, undefined);
  assert.equal(destination.position, undefined);
  assert.equal(destination.pin.visible, false);
  destination.setCities(cities);
  const objects = scene.children.length;

  destination.select(suzhouA.id);
  const first = destination.position!.clone();
  destination.select(suzhouB.id);
  assert.equal(destination.city, suzhouB);
  assert.ok(destination.position!.distanceTo(first) > 0.1);
  // The same pin moves; there is never a second one.
  assert.equal(scene.children.length, objects);

  assert.throws(() => destination.select("unknown"), /unknown/);
  assert.equal(destination.city, suzhouB);

  destination.select(undefined);
  assert.equal(destination.city, undefined);
  assert.equal(destination.position, undefined);
  assert.equal(destination.pin.visible, false);
});

test("AC4: the destination neither adds nor changes a light", () => {
  const scene = new Scene();
  const lights = [new AmbientLight(0xffffff, 2), new DirectionalLight()];
  scene.add(...lights);
  const before = JSON.stringify(lights.map((light) => light.toJSON()));
  const destination = createDestination(scene, () => 10);
  destination.setCities(cities);
  destination.select(budapest.id);
  const found: Light[] = [];
  scene.traverse((object) => {
    if (object instanceof Light) found.push(object);
  });
  assert.deepEqual(found, lights);
  assert.equal(JSON.stringify(lights.map((light) => light.toJSON())), before);
  // Its colours do not depend on the lights either.
  destination.pin.traverse((object) => {
    if (object instanceof Mesh)
      assert.equal(object.material.type, "MeshBasicMaterial");
  });
});

test("AC5: a part of the name finds the city, without accents and case", () => {
  const find = (query: string) =>
    searchCities(cities, query).map(({ id }) => id);
  assert.deepEqual(find("buda"), [budapest.id]);
  assert.deepEqual(find("  BUDAPEST "), [budapest.id]);
  assert.deepEqual(find("osaka"), [osaka.id]);
  assert.deepEqual(find("Ōsaka"), [osaka.id]);
  assert.deepEqual(find("kobenhavn"), [copenhagen.id]);
  assert.deepEqual(find("nothing"), []);
  // Names that start with the text come first, then the alphabet decides.
  assert.deepEqual(find("s"), [
    ...[suzhouA.id, suzhouB.id, sydney.id],
    ...[budapest.id, osaka.id],
  ]);
  assert.equal(find("").length, cities.length);
  assert.equal(find("")[0], birminghamUk.id);
});

test("AC5: cities with the same name have different labels", () => {
  const labels = cityLabels(cities);
  assert.equal(labels.get(budapest.id), "Budapest, Hungary");
  assert.equal(labels.get(birminghamUk.id), "Birmingham, United Kingdom");
  assert.equal(labels.get(birminghamUs.id), "Birmingham, United States");
  assert.equal(labels.get(suzhouA.id), "Suzhou, China (31.3° N, 120.6° E)");
  assert.equal(labels.get(suzhouB.id), "Suzhou, China (33.6° N, 117.0° E)");
  assert.equal(new Set(labels.values()).size, cities.length);
  assert.equal(cityLabels([pristina]).get(pristina.id), "Pristina");
});

const realList = fileURLToPath(
  new URL("../local-assets/earth-v1.3.0/cities/cities.json", import.meta.url),
);
test.skipIf(!existsSync(realList))(
  "AC5: every city of the real package is accepted and has its own label",
  () => {
    const real = parseCities(JSON.parse(readFileSync(realList, "utf8")));
    assert.equal(real.length, 611);
    assert.equal(new Set(cityLabels(real).values()).size, 611);
    assert.equal(searchCities(real, "budapest").length, 1);
  },
);

test("AC7: a wrong list is refused", () => {
  const list = [...cities, pristina];
  assert.deepEqual(parseCities(structuredClone(list)), list);
  for (const wrong of [
    ...[null, {}, "text", [null], [{}]],
    [{ ...budapest, id: 1 }],
    [{ ...budapest, name: "" }],
    [{ ...budapest, country: undefined }],
    [{ ...budapest, country: "Hungary" }],
    [{ ...budapest, lat: "47" }],
    [{ ...budapest, lat: 90.1 }],
    [{ ...budapest, lon: -180.1 }],
    [{ ...budapest, lon: null }],
    [budapest, { ...sydney, id: budapest.id }],
  ])
    assert.throws(() => parseCities(wrong), /cit/i, JSON.stringify(wrong));
});
```

### `e2e/destination.e2e.ts`

```ts
// The choice of the destination city in the game (KAN-56): the late download, the panel and
// the pin. See docs/destination.md.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

const listFile = "/earth/v1.3.0/cities/cities.json";
/** Bloemfontein is next to the start, so its pin is on the first pictures. */
const cities = [
  ["1", "Bloemfontein", "ZA", -29.119994, 26.229913],
  ["2", "Budapest", "HU", 47.501952, 19.081375],
  ["3", "Sydney", "AU", -33.918065, 151.183234],
  ["4", "Suzhou", "CN", 31.304874, 120.595],
  ["5", "Suzhou", "CN", 33.636332, 116.978866],
  ["6", "Ōsaka", "JP", 34.75, 135.460145],
].map(([id, name, country, lat, lon]) => ({ id, name, country, lat, lon }));

interface DestinationState {
  frames: number;
  speed: number;
  bank: number;
  controls: Record<string, boolean>;
  destination: { id: string; position: [number, number, number] } | null;
}
const state = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __flightSmoke: () => DestinationState }
    ).__flightSmoke(),
  );
/** Returns the latitude and the longitude of the pin, or null without a destination. */
async function pinPlace(page: Page) {
  const { destination } = await state(page);
  if (!destination) return null;
  const [x, y, z] = destination.position;
  const degrees = 180 / Math.PI;
  return {
    id: destination.id,
    lat: Math.asin(y / Math.hypot(x, y, z)) * degrees,
    lon: Math.atan2(-z, x) * degrees,
  };
}

/** Serves the sample list, starts the game and returns the requests of the package. */
async function fly(page: Page, body = JSON.stringify(cities)) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/")) requests.push(pathname);
  });
  await page.route(`**${listFile}`, (route) =>
    route.fulfill({ contentType: "application/json", body }),
  );
  await startGame(page);
  await expect(openButton(page)).toBeVisible();
  return requests;
}
const openButton = (page: Page) => page.locator("#destination-open");
const panel = (page: Page) => page.locator("#destination");
const search = (page: Page) => page.getByRole("searchbox", { name: "City" });
const choice = (page: Page, name: string | RegExp) =>
  panel(page).getByRole("listitem").getByRole("button", { name });

/** Opens the panel and chooses the city found by the text. */
async function choose(page: Page, text: string, name: string | RegExp) {
  await openButton(page).click();
  await search(page).fill(text);
  await choice(page, name).click();
  await expect(panel(page)).toBeHidden();
}

test("AC1, AC4: opening the panel loads only the city list, and only once", async ({
  page,
}) => {
  const requests = await fly(page);
  await expect.poll(async () => (await state(page)).frames).toBeGreaterThan(3);
  expect(requests).not.toContain(listFile);
  const before = [...requests];

  await openButton(page).click();
  await expect(choice(page, "Budapest, Hungary")).toBeVisible();
  await page.keyboard.press("Escape");
  await choose(page, "syd", "Sydney, Australia");
  await openButton(page).click();
  await expect(choice(page, "Budapest, Hungary")).toBeVisible();
  // Neither the light map nor any other file of the package follows.
  const added = requests.filter((path) => !before.includes(path));
  expect(added.filter((path) => !/\/(wave|noise)/.test(path))).toEqual([
    listFile,
  ]);
  expect(requests.filter((path) => /night|lights/.test(path))).toEqual([]);
});

test("AC2, AC3: the pin moves to the chosen city", async ({ page }) => {
  await fly(page);
  expect(await pinPlace(page)).toBeNull();
  for (const [text, name, index] of [
    ["buda", "Budapest, Hungary", 1],
    ["sydney", "Sydney, Australia", 2],
    ["suz", /33\.6/, 4],
    ["suz", /31\.3/, 3],
  ] as const) {
    await choose(page, text, name);
    const { id, lat, lon } = cities[index];
    const place = (await pinPlace(page))!;
    expect(place.id).toBe(id);
    expect(place.lat).toBeCloseTo(lat as number, 4);
    expect(place.lon).toBeCloseTo(lon as number, 4);
    await expect(openButton(page)).toContainText(cities[index].name as string);
  }
  // Only the last choice is marked in the list.
  await openButton(page).click();
  const marked = panel(page).locator("li [aria-current=true]");
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText("31.3");
  await page.getByRole("button", { name: "Clear destination" }).click();
  expect(await pinPlace(page)).toBeNull();
  await expect(openButton(page)).toHaveText("Destination");
});

test("AC2: the pin is visible in the picture", async ({ page }) => {
  await fly(page);
  /** Returns how many pixels of the picture have the red of the pin. */
  const redPixels = async () => {
    const picture = await page.locator("#app canvas").screenshot();
    return page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, image.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i] > 200 && data[i + 1] < 70 && data[i + 2] < 100) count++;
      return count;
    }, picture.toString("base64"));
  };
  // The red letter of the compass is not on the canvas, but it covers it.
  await page.addStyleTag({ content: "#compass { visibility: hidden }" });
  expect(await redPixels()).toBeLessThan(5);
  await choose(page, "bloem", "Bloemfontein, South Africa");
  await expect.poll(redPixels).toBeGreaterThan(20);
});

test("AC5: the search ignores accents and tells when nothing is found", async ({
  page,
}) => {
  await fly(page);
  await openButton(page).click();
  await search(page).fill("osaka");
  await expect(panel(page).getByRole("listitem")).toHaveCount(1);
  await expect(choice(page, "Ōsaka, Japan")).toBeVisible();
  await search(page).fill("atlantis");
  await expect(panel(page).getByRole("listitem")).toHaveCount(0);
  await expect(panel(page).getByRole("status")).toHaveText("No city found.");
});

test("AC6: typing does not steer, and a held key can be released", async ({
  page,
}) => {
  await fly(page);
  await page.keyboard.down("d");
  await expect.poll(async () => (await state(page)).controls.right).toBe(true);
  await openButton(page).click();
  await expect(search(page)).toBeFocused();
  await page.keyboard.up("d");
  expect((await state(page)).controls.right).toBe(false);

  for (const key of ["w", "a", "s", "d", "f", "e", "g"]) {
    await page.keyboard.down(key);
    const { controls } = await state(page);
    expect(Object.values(controls)).not.toContain(true);
    await page.keyboard.up(key);
  }
  await expect(search(page)).toHaveValue("wasdfeg");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(openButton(page)).toBeFocused();
  // The plane can be controlled again.
  await page.keyboard.down("a");
  await expect.poll(async () => (await state(page)).controls.left).toBe(true);
  await page.keyboard.up("a");
});

for (const [problem, wrong] of [
  ["missing", { status: 404 }],
  ["damaged", { status: 200, body: '[{"id":"1"}]' }],
] as const)
  test(`AC7: a ${problem} list can be loaded again`, async ({ page }) => {
    await fly(page);
    await page.route(`**${listFile}`, (route) => route.fulfill(wrong));
    await openButton(page).click();
    await expect(panel(page).getByRole("status")).toHaveText(
      "The cities could not be loaded.",
    );
    const { frames } = await state(page);
    await expect
      .poll(async () => (await state(page)).frames)
      .toBeGreaterThan(frames);
    await expect(page.locator("#error")).toBeHidden();
    await page.unroute(`**${listFile}`);
    await page.route(`**${listFile}`, (route) =>
      route.fulfill({ body: JSON.stringify(cities) }),
    );
    await panel(page).getByRole("button", { name: "Retry" }).click();
    await expect(choice(page, "Budapest, Hungary")).toBeVisible();
    await expect(
      panel(page).getByRole("button", { name: "Retry" }),
    ).toBeHidden();
  });

for (const [width, height] of [
  [320, 568],
  [568, 320],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC8: the button covers nothing and the panel fits", async ({
      page,
    }) => {
      await fly(page);
      await expect(page.locator("#joystick")).toBeVisible();
      await openButton(page).tap();
      await choice(page, "Bloemfontein, South Africa").tap();
      await expect(panel(page)).toBeHidden();
      // With the name in it, this is the widest state of the button.
      const button = (await openButton(page).boundingBox())!;
      expect(button.x).toBeGreaterThanOrEqual(0);
      expect(button.height).toBeGreaterThanOrEqual(40);
      for (const selector of [
        ...["#change-quality", "#speed", "#joystick", "#compass"],
        "#action-buttons",
      ]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart =
          button.x + button.width <= other.x ||
          other.x + other.width <= button.x ||
          button.y + button.height <= other.y ||
          other.y + other.height <= button.y;
        expect(apart, selector).toBe(true);
      }
      await openButton(page).tap();
      const box = (await panel(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      await page.getByRole("button", { name: "Clear destination" }).tap();
      expect(await pinPlace(page)).toBeNull();
    });
  });
```

### Változások a meglévő tesztekben

```diff
diff --git a/e2e/earth.e2e.ts b/e2e/earth.e2e.ts
index 16a60d6..699dec0 100644
--- a/e2e/earth.e2e.ts
+++ b/e2e/earth.e2e.ts
@@ -417,2 +417,4 @@ test.describe("the build without the Earth package", () => {
     await expect(page.locator("#loading")).toBeHidden();
+    // Without the package there is no city list (KAN-56 AC9).
+    await expect(page.locator("#destination-open")).toBeHidden();
     // The globe shows the picture.
diff --git a/tests/docs.test.ts b/tests/docs.test.ts
index 1ead734..6066797 100644
--- a/tests/docs.test.ts
+++ b/tests/docs.test.ts
@@ -127 +127,16 @@ test("KAN-39 AC9: the flight above the terrain is documented", () => {
 });
+
+test("KAN-56 AC10: the destination is documented", () => {
+  const destination = read("docs/destination.md");
+  for (const topic of [
+    ...["src/earth/cities.ts", "src/earth/destination.ts"],
+    ...["src/destinationPanel.ts", "createDestination()", "loadCities()"],
+    ...["cities/cities.json", "parseCities()", "select(", "position"],
+    ...["`id`", "Retry", "night/lights.jpg", "__flightSmoke()"],
+  ])
+    assert.ok(destination.includes(topic), topic);
+  assert.doesNotMatch(destination, /[áéíóöőúüű]/i);
+  assert.ok(read("README.md").includes("(docs/destination.md)"));
+  for (const file of ["cities.ts", "destination.ts"])
+    assert.ok(read("docs/architecture.md").includes(`src/earth/${file}`));
+});
diff --git a/tests/earth-assets.test.ts b/tests/earth-assets.test.ts
index ec41b0d..a7b24ab 100644
--- a/tests/earth-assets.test.ts
+++ b/tests/earth-assets.test.ts
@@ -783,2 +783,26 @@ test("KAN-31 AC9: optional layers, the manifest and licences are not requested",

+test("KAN-56 AC1, AC7: the city list is one separate, checked request", async () => {
+  const { createEarthLoader, EarthAssetError } = await loaderModule();
+  const browser = fakeBrowser();
+  const loader = createEarthLoader({ source: "local" });
+  const city = { id: "1", name: "Budapest", country: "HU", lat: 47.5, lon: 19 };
+  const answer = async (status: number, body: string) => {
+    const loading = loader.loadCities();
+    assert.equal(browser.requests.at(-1)!.url, `${prefix}cities/cities.json`);
+    browser.requests.at(-1)!.respond(status, body);
+    return loading;
+  };
+  assert.deepEqual(await answer(200, JSON.stringify([city])), [city]);
+  for (const [status, body] of [
+    [404, "missing"],
+    [200, "<!doctype html>"],
+    [200, JSON.stringify([{ ...city, lat: 100 }])],
+  ] as const) {
+    const error = await rejection(answer(status, body));
+    assert.ok(error instanceof EarthAssetError);
+    assert.equal(error.file, "cities/cities.json");
+  }
+  assert.equal(browser.requests.length, 4);
+});
+
 test("KAN-31 AC10: only a same-origin path is accepted as the base address", async () => {
```

## 2. A városlista — kész

**Fájlok:** `src/earth/cities.ts` (új), `src/earth/assets.ts`. Az ellenőrzés a dekódolás része, ezért a
hibás lista ugyanolyan betöltési hiba, mint a hiányzó.

**Kritériumok:** AC1, AC5, AC7. **Tesztek:** `cities.test.ts` AC5, AC7; `earth-assets.test.ts` `KAN-56`.

## 3. A célpont — kész

**Fájlok:** `src/earth/destination.ts` (új), `src/scale.ts`. Egyetlen gombostű mozog a felszínen, a
fényektől független anyaggal.

**Kritériumok:** AC2, AC3, AC4. **Tesztek:** `cities.test.ts` AC2, AC3, AC4; `scale.test.ts` zöld marad.

## 4. A panel és a bekötés (magas kockázat) — kész

**Fájlok:** `src/destinationPanel.ts` (új), `index.html`, `src/style.css`, `src/main.ts`. A gomb a bal
felső sarokban van, csak a csomagos buildben. A kereső asztali gépen kap fókuszt, hogy telefonon ne
nyíljon fel magától a billentyűzet.

**Kritériumok:** AC1–AC4, AC6–AC9. **Tesztek:** `destination.e2e.ts`; `earth.e2e.ts`, `loading.e2e.ts`,
`mobile-controls.e2e.ts` és `smoke.e2e.ts` zöld marad.

## 5. Fejlesztői dokumentáció (angol) — kész

**Fájlok:** `docs/destination.md` (új), `docs/architecture.md`, `docs/earth-assets.md`,
`docs/browser-tests.md`, `docs/scale.md`, `docs/COVERAGE.md`, `vitest.config.ts`, `README.md`.

**Kritérium:** AC10. **Teszt:** `docs.test.ts` `KAN-56 AC10`.

## Lefedettség

| AC   | Feladat | Teszt                                                                                     |
| ---- | ------- | ----------------------------------------------------------------------------------------- |
| AC1  | 1, 2, 4 | `destination.e2e.ts` AC1; `earth-assets.test.ts` `KAN-56`                                 |
| AC2  | 1, 3, 4 | `cities.test.ts` AC2; `destination.e2e.ts` AC2 (2 teszt)                                  |
| AC3  | 1, 3, 4 | `cities.test.ts` AC3; `destination.e2e.ts` AC3                                            |
| AC4  | 1, 3, 4 | `cities.test.ts` AC4; `destination.e2e.ts` AC4                                            |
| AC5  | 1, 2, 4 | `cities.test.ts` AC5 (2 teszt); `destination.e2e.ts` AC5                                  |
| AC6  | 1, 4    | `destination.e2e.ts` AC6                                                                  |
| AC7  | 1, 2, 4 | `cities.test.ts` AC7; `earth-assets.test.ts` `KAN-56`; `destination.e2e.ts` AC7 (2 teszt) |
| AC8  | 1, 4    | `destination.e2e.ts` AC8 (2 teszt)                                                        |
| AC9  | 1, 4    | `earth.e2e.ts` `KAN-37 AC6`                                                               |
| AC10 | 1, 5    | `docs.test.ts` `KAN-56 AC10`                                                              |

## Graphify queries

- 2: `graphify explain "createEarthLoader()"`
- 3: `graphify explain "raiseTerrain()"`
- 4: `graphify explain "createActionButtons()"`, `graphify explain "loadUntilReady()"`
- 5: `graphify query "cities destination city selection optional layer assets"`
