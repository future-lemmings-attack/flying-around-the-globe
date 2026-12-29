Spec: plan/spec/KAN-57-display-visible-city-labels/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-57 megvalósítás: a látható városok feliratai

## Hatáselemzés (graphify)

- `src/main.ts`, `start()` és `drawFrame()`: **magas kockázat**, a legnagyobb god node. A rajzolás után egy
  hívás kerül bele; ekkor a kamera mátrixai már az új képkockához tartoznak.
- `src/earth/destination.ts`, `createDestination()`: új olvasható tulajdonság; a meglévők nem változnak.
- `src/destinationPanel.ts`: nem változik; a kapcsoló a panel HTML-jében van, de a feliratok kezelik.
- A jelenet, a fények és `createEarthLoader()` nem változik.

## Szabályok

- Kódmódosítás után `graphify update .`. Előbb a teszt, utána a kód. Az új kódhoz angol komment kell, a
  `docs/` és a játékos szövegei angolok. Commit csak kérésre. Playwright egyszerre egy példányban.

## Rögzített interfészek

| Hely                       | Név                                                       | Szerep                                                    |
| -------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| `src/earth/cityNames.ts`   | `placeOnScreen(point, camera, width, height)`             | a pont helye képpontban, vagy `undefined`                 |
| `src/earth/cityNames.ts`   | `NameBox`, `layoutNames(names, width, height, shown)`     | a kiírható feliratok és a helyük                          |
| `src/earth/destination.ts` | `cities`, `PIN_HEAD`                                      | a városok listája; a gombostű fejének sugara és magassága |
| `src/cityNameLayer.ts`     | `createCityNameLayer(destination, camera, surfaceRadius)` | `update()`, `shown`                                       |
| `index.html`               | `#city-names`, `#city-names-toggle`                       | a feliratok rétege és a kapcsoló                          |
| smoke állapot              | `names`, `lights`, `destination.screen`                   | feliratok; fények; a gombostű fejének helye képpontban    |

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `tests/city-names.test.ts`, `e2e/city-names.e2e.ts`; bővül `tests/docs.test.ts` és `e2e/earth.e2e.ts`
(a csomag nélküli buildben nincs felirat, a kapcsoló rejtett).

**Piros:** a `cityNames.ts` modul, a feliratok és a kapcsoló hiányzik. **Zöld:** a 2–4. feladat végén.

`tests/city-names.test.ts`:

```ts
// Which names of cities are visible, and where they are on the screen. The labels in the page
// are checked by e2e/city-names.e2e.ts. See docs/destination.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { MathUtils, PerspectiveCamera, Scene, Vector3 } from "three";
import { cameraPlace, verticalFov } from "../src/camera.ts";
import { createDestination } from "../src/earth/destination.ts";
import {
  layoutNames,
  placeOnScreen,
  type NameBox,
} from "../src/earth/cityNames.ts";
import { FLIGHT_ALTITUDE, RADIUS } from "../src/scale.ts";

const [WIDTH, HEIGHT] = [1280, 720];
const camera = new PerspectiveCamera(verticalFov(16 / 9), 16 / 9, 0.05, 100);
/** Moves the camera of the game above the equator, flying east. Input: the longitude. */
function flyTo(lon: number) {
  const angle = MathUtils.degToRad(lon);
  const position = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
  const heading = new Vector3(-Math.sin(angle), 0, -Math.cos(angle));
  cameraPlace(position, heading, camera.position);
  camera.up.copy(heading);
  camera.lookAt(position.multiplyScalar(RADIUS + FLIGHT_ALTITUDE));
  camera.updateMatrixWorld();
}
/** A place on the ground at the equator. */
const ground = (lon: number) =>
  new Vector3(RADIUS, 0, 0).applyAxisAngle(
    new Vector3(0, 1, 0),
    MathUtils.degToRad(lon),
  );
const place = (point: Vector3) => placeOnScreen(point, camera, WIDTH, HEIGHT);

test("AC1: the place on the screen follows the camera", () => {
  flyTo(0);
  // The camera looks at this point.
  const middle = place(new Vector3(RADIUS + FLIGHT_ALTITUDE, 0, 0))!;
  assert.ok(Math.abs(middle.x - WIDTH / 2) < 1e-6);
  assert.ok(Math.abs(middle.y - HEIGHT / 2) < 1e-6);
  // Flying east, the south is on the right and the way ahead is up.
  const south = place(new Vector3(RADIUS, -1, 0).setLength(RADIUS))!;
  assert.ok(south.x > WIDTH / 2 + 50);
  // The city comes closer and passes below the plane without a jump.
  let previous = place(ground(10))!;
  for (let lon = 0.1; lon < 15; lon += 0.1) {
    flyTo(lon);
    const now = place(ground(10))!;
    assert.ok(now.y > previous.y && now.y - previous.y < 10);
    assert.ok(Math.abs(now.x - WIDTH / 2) < 1e-6);
    previous = now;
  }
  assert.ok(previous.y > HEIGHT / 2);
});

test("AC2: a city beyond the horizon is hidden and comes back", () => {
  // Without the edge of the picture only the horizon hides a city.
  const wide = new PerspectiveCamera(150, 1, 0.05, 100);
  wide.position.set(RADIUS * 1.5, 0, 0);
  wide.lookAt(0, 0, 0);
  wide.updateMatrixWorld();
  const horizon = MathUtils.radToDeg(Math.acos(1 / 1.5));
  const visible = (point: Vector3) =>
    placeOnScreen(point, wide, 500, 500) !== undefined;
  assert.equal(visible(ground(horizon - 0.1)), true);
  assert.equal(visible(ground(horizon + 0.1)), false);
  assert.equal(visible(ground(180)), false);
  // The top of a mountain or a pin is still visible when its foot is not.
  assert.equal(visible(ground(horizon + 3).setLength(RADIUS + 0.2)), true);

  // A whole round with the camera of the game: visible, hidden, and visible again.
  const seen: boolean[] = [];
  for (let lon = 0; lon <= 360; lon++) {
    flyTo(lon);
    const now = place(ground(5)) !== undefined;
    if (now !== seen.at(-1)) seen.push(now);
  }
  assert.deepEqual(seen, [true, false, true]);
});

test("a point outside of the picture has no place", () => {
  flyTo(0);
  assert.equal(place(ground(-25)), undefined);
});

const box = (id: string, x: number, y: number, more = {}): NameBox => ({
  ...{ id, x, y, gap: 8, width: 100, height: 20, selected: false },
  ...more,
});
const layout = (names: NameBox[], shown: string[] = []) =>
  layoutNames(names, WIDTH, HEIGHT, new Set(shown));
const ids = (names: NameBox[], shown?: string[]) =>
  layout(names, shown).map(({ id }) => id);

test("AC3: the destination wins when two names overlap", () => {
  const near = [box("a", 300, 200), box("b", 305, 205)];
  assert.deepEqual(ids(near), ["a"]);
  assert.deepEqual(ids([near[0], { ...near[1], selected: true }]), ["b"]);
  // Even if the other one is already on the screen.
  assert.deepEqual(ids([near[0], { ...near[1], selected: true }], ["a"]), [
    "b",
  ]);
  assert.deepEqual(ids([near[0], box("c", 300, 240)]), ["a", "c"]);
});

test("AC6: a name at the edge moves to the other side or is left out", () => {
  const [name] = layout([box("a", 1200, 300)]);
  assert.deepEqual([name.left, name.top], [1092, 290]);
  assert.deepEqual(ids([box("a", 300, 5)]), []);
  // The destination stays readable: it is moved into the picture.
  const [target] = layout([box("a", 300, 5, { selected: true })]);
  assert.deepEqual([target.left, target.top], [308, 0]);
  const wide = { selected: true, width: 1000 };
  const [long] = layout([box("a", 640, 300, wide)]);
  assert.deepEqual([long.left, long.top], [280, 290]);
});

test("the plane is not covered, except by the name of the destination", () => {
  const middle = box("a", WIDTH / 2, HEIGHT / 2);
  assert.deepEqual(ids([middle]), []);
  assert.deepEqual(ids([{ ...middle, selected: true }]), ["a"]);
});

test("AC7: a name that is already shown is not replaced by a new one", () => {
  const names = [box("a", 300, 200), box("b", 305, 205)];
  assert.deepEqual(ids(names, ["b"]), ["b"]);
  assert.deepEqual(ids(names, ["a", "b"]), ["a"]);
});

test("AC5: the destination gives the list of the cities", () => {
  const destination = createDestination(new Scene(), () => RADIUS);
  assert.deepEqual(destination.cities, []);
  const list = [{ id: "1", name: "Oslo", country: "NO", lat: 60, lon: 11 }];
  destination.setCities(list);
  assert.deepEqual(destination.cities, list);
});
```

`e2e/city-names.e2e.ts`:

```ts
// The names of the cities next to their places in the game. See docs/destination.md.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 1280, height: 720 } });

/** The flight starts at 30° S, 26° E and goes north. */
const cities = [
  ["1", "Durban", -29.863067, 30.978065],
  // At the same place as Durban.
  ["2", "Durban Twin", -29.863067, 30.978065],
  ["3", "Windhoek", -22.55941, 17.08323],
  ["4", "Harare", -17.82772, 31.05337],
  ["5", "Honolulu", 21.30694, -157.85833],
  ["6", "Lusaka", -15.40669, 28.28713],
].map(([id, name, lat, lon]) => ({ id, name, country: "ZA", lat, lon }));

interface NamesState {
  frames: number;
  names: { id: string; x: number; y: number }[];
  destination: { id: string; screen: [number, number] } | null;
  lights: unknown[];
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => NamesState }).__flightSmoke(),
  );
const labels = (page: Page) => page.locator("#city-names > :visible");
const toggle = (page: Page) =>
  page.getByRole("checkbox", { name: "Show city names" });
const openButton = (page: Page) => page.locator("#destination-open");

/** Starts the game with the sample list. Returns the requests of the package. */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/")) requests.push(pathname);
  });
  await page.route("**/cities/cities.json", (route) =>
    route.fulfill({ body: JSON.stringify(cities) }),
  );
  await startGame(page);
  await expect(openButton(page)).toBeVisible();
  return requests;
}
async function choose(page: Page, name: string) {
  await openButton(page).click();
  await page.locator("#destination-search").fill(name);
  await page.locator("#destination-list button").first().click();
}
/** Turns the names on or off in the panel and closes it. */
async function setNames(page: Page, on: boolean) {
  await openButton(page).click();
  await toggle(page).setChecked(on);
  await openButton(page).click();
}

/** Returns the pin and the label of the destination, both from the same frame. */
const pinAndLabel = (page: Page) =>
  page.evaluate(() => {
    const { destination } = (
      window as unknown as { __flightSmoke: () => NamesState }
    ).__flightSmoke();
    const label = document.querySelector("#city-names .destination")!;
    const { left, right, top, bottom } = label.getBoundingClientRect();
    return { screen: destination!.screen, left, right, top, bottom };
  });

test("AC1: the name stays next to the pin while the camera moves", async ({
  page,
}) => {
  await fly(page);
  await choose(page, "Harare");
  await expect(labels(page)).toHaveText(["Harare"]);
  const check = async () => {
    const { screen, left, right, top, bottom } = await pinAndLabel(page);
    const [x, y] = screen;
    const { height } = page.viewportSize()!;
    // The label is beside the head of the pin, whose radius is about 3% of the picture.
    const gap = Math.max(left - x, x - right);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(height * 0.035 + 12);
    expect(y).toBeGreaterThan(top);
    expect(y).toBeLessThan(bottom);
    return y;
  };
  const start = await check();
  await page.keyboard.down("d");
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(150);
    await check();
  }
  await page.keyboard.up("d");
  await expect.poll(check).not.toBeCloseTo(start, 0);
  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(900);
  // The names move with the next drawn picture.
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 1);
  await check();
});

test("AC2, AC5: the switch shows the cities of this side of the Earth", async ({
  page,
}) => {
  await fly(page);
  await expect(labels(page)).toHaveCount(0);
  await choose(page, "Honolulu");
  await expect(page.locator("#guide")).toBeVisible();
  // It is on the other side of the Earth.
  await expect(labels(page)).toHaveCount(0);

  await openButton(page).click();
  await expect(toggle(page)).not.toBeChecked();
  await openButton(page).click();
  await setNames(page, true);
  await expect(labels(page).filter({ hasText: "Harare" })).toHaveCount(1);
  await expect(labels(page).filter({ hasText: "Windhoek" })).toHaveCount(1);
  await expect(labels(page).filter({ hasText: "Honolulu" })).toHaveCount(0);

  await choose(page, "Harare");
  await setNames(page, false);
  await expect(labels(page)).toHaveText(["Harare"]);
  await page.locator("#guide-remove").click();
  await expect(labels(page)).toHaveCount(0);
});

test("AC3: the destination is readable at a crowded place", async ({
  page,
}) => {
  await fly(page);
  await setNames(page, true);
  const durban = labels(page).filter({ hasText: "Durban" });
  await expect(durban).toHaveText(["Durban"]);
  await choose(page, "Durban Twin");
  await expect(durban).toHaveText(["Durban Twin"]);
});

test("AC4: the switch changes no light and loads no night data", async ({
  page,
}) => {
  const requests = await fly(page);
  const before = [...requests];
  const { lights } = await state(page);
  expect(lights).toHaveLength(2);
  await setNames(page, true);
  await expect(labels(page)).not.toHaveCount(0);
  expect((await state(page)).lights).toEqual(lights);
  await setNames(page, false);
  await expect(labels(page)).toHaveCount(0);
  expect((await state(page)).lights).toEqual(lights);
  const added = requests.slice(before.length);
  expect(added).toHaveLength(1);
  expect(added[0]).toMatch(/\/cities\/cities\.json$/);
});

for (const [width, height, touch] of [
  [320, 568, true],
  [568, 320, true],
  [1280, 720, false],
] as const)
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    test("AC6, AC8: the names fit and let the pointer through", async ({
      page,
    }) => {
      // A dense grid of cities around the start.
      const grid = Array.from({ length: 400 }, (_, i) => ({
        ...{ id: `g${i}`, name: `City number ${i}`, country: "ZA" },
        ...{ lat: -45 + (i % 20) * 2, lon: 5 + Math.floor(i / 20) * 2 },
      }));
      await page.route("**/cities/cities.json", (route) =>
        route.fulfill({ body: JSON.stringify(grid) }),
      );
      await startGame(page);
      await openButton(page).click();
      const row = (await page
        .locator("label:has(#city-names-toggle)")
        .boundingBox())!;
      expect(row.height).toBeGreaterThanOrEqual(40);
      expect(row.x + row.width).toBeLessThanOrEqual(width);
      await toggle(page).check();
      await openButton(page).click();
      await expect.poll(() => labels(page).count()).toBeGreaterThan(3);
      // Read in one step, because the labels move.
      const boxes = await labels(page).evaluateAll((all) =>
        all.map((label) => {
          const { left, right, top, bottom } = label.getBoundingClientRect();
          const { pointerEvents } = getComputedStyle(label);
          return { left, right, top, bottom, pointerEvents };
        }),
      );
      boxes.forEach((a, i) => {
        expect(a.pointerEvents).toBe("none");
        expect(a.left).toBeGreaterThanOrEqual(0);
        expect(a.top).toBeGreaterThanOrEqual(0);
        expect(a.right).toBeLessThanOrEqual(width);
        expect(a.bottom).toBeLessThanOrEqual(height);
        for (const b of boxes.slice(i + 1))
          expect(
            a.right <= b.left ||
              b.right <= a.left ||
              a.bottom <= b.top ||
              b.bottom <= a.top,
          ).toBe(true);
      });
    });
  });
```

`tests/docs.test.ts`:

```ts
test("KAN-57 AC10: the names of the cities are documented", () => {
  const destination = read("docs/destination.md");
  for (const topic of [
    ...["src/earth/cityNames.ts", "src/cityNameLayer.ts", "Show city names"],
    ...["placeOnScreen()", "layoutNames()", "horizon", "overlap"],
  ])
    assert.ok(destination.includes(topic), topic);
});
```

### 2. Láthatóság és elrendezés (AC1, AC2, AC3, AC6, AC7) — kész

**Fájlok:** új `src/earth/cityNames.ts`; `src/earth/destination.ts`, `vitest.config.ts`, `docs/COVERAGE.md`.

A pont akkor látható, ha a kamerától mért szöge nem nagyobb a kamera és a pont saját horizontjának összegénél, és
a képen belül van. Az elrendezés sorrendje: cél, korábban látott, lista. **Teszt:** `tests/city-names.test.ts`.

### 3. A réteg és a kapcsoló (AC1–AC6, AC8, AC9) — kész

**Fájlok:** új `src/cityNameLayer.ts`; `index.html`, `src/style.css`, `src/main.ts` (**magas kockázat**).

Városonként egy felirat készül, amikor először kerül a képre; a szélességét egyszer méri. **Teszt:** `e2e/city-names.e2e.ts`.

### 4. Dokumentáció (AC10) — kész

**Fájlok:** `docs/destination.md`, `docs/architecture.md`, `docs/browser-tests.md`, `docs/COVERAGE.md`.
**Teszt:** `docs.test.ts` KAN-57 AC10.

**Zárás:** `npx vitest run`, `npx playwright test`, `npx tsc --noEmit`, `npx eslint .`, `npx prettier --check .`,
`graphify update .`.

## Lefedettség

| AC   | Feladat | Teszt                                                                |
| ---- | ------- | -------------------------------------------------------------------- |
| AC1  | 2, 3    | `city-names.test.ts` AC1; `city-names.e2e.ts` AC1                    |
| AC2  | 2, 3    | `city-names.test.ts` AC2; `city-names.e2e.ts` AC2, AC5               |
| AC3  | 2, 3    | `city-names.test.ts` AC3; `city-names.e2e.ts` AC3                    |
| AC4  | 3       | `city-names.e2e.ts` AC4                                              |
| AC5  | 2, 3    | `city-names.test.ts` AC5; `city-names.e2e.ts` AC2, AC5               |
| AC6  | 2, 3    | `city-names.test.ts` AC6; `city-names.e2e.ts` AC6, AC8 (három méret) |
| AC7  | 2       | `city-names.test.ts` AC7                                             |
| AC8  | 3       | `city-names.e2e.ts` AC6, AC8                                         |
| AC9  | 3       | `earth.e2e.ts`, KAN-37 AC6                                           |
| AC10 | 4       | `docs.test.ts` KAN-57 AC10                                           |

## Graphify queries

- 2. feladat: `graphify explain "createDestination()"`, `graphify explain "cameraPlace()"`
- 3. feladat: `graphify query "drawFrame destination guide hud"`, `graphify explain "createDestinationPanel()"`
- 4. feladat: `graphify query "Destination The panel"`
