Spec: plan/spec/KAN-25/spec.md
Execution: inline

# KAN-25 megvalósítás: dinamikus iránytű HUD

## Hatáselemzés (graphify)

- `flight.ts`: csak a `main.ts` és a `flight.test.ts` importálja. Az új
  függvények (`latLonToVector()`, `computeBearing()`) tisztán bővítik.
  Alacsony kockázat.
- `start()` (`src/main.ts`): az egyetlen hívási csomópont. Közvetlenül hívja
  az `advanceFlight()`, `updateBank()`, `createFlight()`, `createTrail()` és
  `dissipateClouds()` függvényeket. Közepes kockázat: a kamera és a billenés
  sorai nem változhatnak.
- `vitest.config.ts` coverage `include`: a `vitest` god node-ot érinti.
  **Magas kockázat**: a `coverage-thresholds.json` ratchet (lines 100,
  branches 88) az új `src/compass.ts`-re is vonatkozik.
- `e2e/` (Playwright, `--mode smoke`, `__flightSmoke`): külön community. Az
  új e2e fájl nem módosítja a meglévő `smoke.e2e.ts`-t.
- Nincs jsdom vagy happy-dom. A Vitest DOM-tesztek strukturális kamu
  `{ style: { transform } }` objektummal futnak, új függőség nélkül.

## Rögzített szerződések (a tesztek ezekre építenek)

- `computeBearing(position, heading, fallback = 0)`: radián, [0, 2π),
  északtól óramutató szerint. A pólus-küszöb `POLE_EPSILON = 1e-9` (a
  normalizálás előtti észak-vetület hossza).
- `smoothAngle(current, target, delta, rate = 10)`: radián, folytonos (nem
  normalizált) eredmény. A `rate ≤ 10` biztosítja, hogy egy 60 fps-es
  képkockán a 180°-os célváltás < 30°-ot lépjen.
- `createCompass(rose: { style: { transform: string } })`: ez a spec
  `SVGElement | HTMLElement` típusának strukturális szűkítése. Az
  `update()` minden hívása pontosan egyszer írja a `rose.style.transform`-ot
  `rotate(<fok>deg)` formában, ahol a fok = −(simított bearing) fokban,
  folytonosan.
- DOM: `#compass` (SVG), benne `#compass-rose` (forgó `<g>`, négy `<text>`
  elemmel: `N`, `E`, `S`, `W`) és `#compass-marker` (rögzített háromszög).

## 1. AC-tesztek (piros) — kész

Fájlok: `tests/flight.test.ts` (bővítés), `tests/compass.test.ts` (új),
`tests/compass-alloc.test.ts` (új, külön fájl a modulszintű `vi.mock` miatt),
`e2e/compass.e2e.ts` (új). A meglévő mintát követik: Vitest +
`node:assert/strict`, illetve Playwright `expect`. A teszt nevében ott az AC
azonosítója.

Elvárt állapot: a Vitest-tesztek importhibával pirosak (`computeBearing`,
`latLonToVector` és a `src/compass.ts` még nem létezik). Az e2e tesztek
pirosak, mert nincs `#compass`. A 6. task végére mind zöld.

### `tests/flight.test.ts` (AC7–AC13)

```ts
// importbővítés: SphereGeometry, computeBearing, latLonToVector
import { SphereGeometry, Vector3 } from "three";
import {
  advanceFlight,
  computeBearing,
  createFlight,
  dissipateClouds,
  latLonToVector,
  turnRate,
  updateBank,
} from "../src/flight.ts";

const rad = (deg: number) => (deg * Math.PI) / 180;
const TAU = Math.PI * 2;
const angleDiff = (a: number, b: number) =>
  Math.atan2(Math.sin(a - b), Math.cos(a - b));
const closeAngle = (actual: number, expected: number, epsilon = 1e-9) =>
  assert.ok(
    Math.abs(angleDiff(actual, expected)) < epsilon,
    `${actual} != ${expected}`,
  );
// A latLonToVector() deriváltjai: helyi északi és keleti érintő egységvektor.
const tangents = (lat: number, lon: number) => ({
  north: new Vector3(
    -Math.sin(lat) * Math.cos(lon),
    Math.cos(lat),
    Math.sin(lat) * Math.sin(lon),
  ),
  east: new Vector3(-Math.sin(lon), 0, -Math.cos(lon)),
});
const cardinals = (lat: number, lon: number): [Vector3, number][] => {
  const { north, east } = tangents(lat, lon);
  return [
    [north, 0],
    [east, Math.PI / 2],
    [north.clone().negate(), Math.PI],
    [east.clone().negate(), (3 * Math.PI) / 2],
  ];
};
const expectCardinals = (lat: number, lon: number, epsilon = 1e-9) => {
  const position = latLonToVector(lat, lon);
  for (const [heading, expected] of cardinals(lat, lon)) {
    const bearing = computeBearing(position, heading);
    assert.ok(bearing >= 0 && bearing < TAU, `range ${bearing}`);
    closeAngle(bearing, expected, epsilon);
  }
};

test("AC7: +Y a textúra északja, lon +90° a −Z irány", () => {
  near(latLonToVector(rad(90), 0), new Vector3(0, 1, 0), 1e-12);
  near(latLonToVector(0, 0), new Vector3(1, 0, 0), 1e-12);
  near(latLonToVector(0, rad(90)), new Vector3(0, 0, -1), 1e-12);
  const sphere = new SphereGeometry(1, 64, 32);
  const uv = sphere.getAttribute("uv");
  const position = sphere.getAttribute("position");
  const vertexWhere = (match: (u: number, v: number) => boolean) => {
    for (let i = 0; i < uv.count; i++)
      if (match(uv.getX(i), uv.getY(i)))
        return new Vector3().fromBufferAttribute(position, i);
    throw new Error("nincs ilyen csúcs");
  };
  const at = (u: number, v: number) =>
    vertexWhere((x, y) => Math.abs(x - u) < 1e-9 && Math.abs(y - v) < 1e-9);
  near(at(0.5, 0.5), latLonToVector(0, 0), 1e-9);
  near(at(0.75, 0.5), latLonToVector(0, rad(90)), 1e-9);
  near(
    vertexWhere((_, v) => v === 1),
    latLonToVector(rad(90), 0),
    1e-9,
  );
});

test("AC8: az Egyenlítőn a négy égtáj bearingje 0, π/2, π, 3π/2", () => {
  expectCardinals(0, 0);
  expectCardinals(0, rad(26));
});

test("AC9: mindkét féltekén, több hosszúságon helyes", () => {
  for (const [lat, lon] of [
    [60, 26],
    [60, -120],
    [-45, 26],
    [-45, -120],
  ])
    expectCardinals(rad(lat), rad(lon));
});

test("AC10: pontosan a pólusokon a fallback-et adja, NaN nélkül", () => {
  for (const pole of [new Vector3(0, 1, 0), new Vector3(0, -1, 0)]) {
    const heading = new Vector3(1, 0, 0);
    assert.equal(computeBearing(pole, heading, 1.23), 1.23);
    assert.equal(computeBearing(pole, heading), 0);
    assert.ok(Number.isFinite(computeBearing(pole, heading)));
  }
});

test("AC11: 89,9999°-on a bearing véges és helyes", () => {
  expectCardinals(rad(89.9999), rad(26), 1e-6);
  expectCardinals(rad(-89.9999), rad(-120), 1e-6);
});

test("AC12: a computeBearing() nem módosítja a bemenetet", () => {
  const position = latLonToVector(rad(30), rad(40));
  const heading = tangents(rad(30), rad(40)).east;
  const [p, h] = [position.clone(), heading.clone()];
  computeBearing(position, heading, 2);
  assert.ok(position.equals(p));
  assert.ok(heading.equals(h));
});

test("AC13: jobbra fordulás növeli, balra csökkenti a bearinget", () => {
  for (const [input, sign] of [
    [controls(false, false, true), 1],
    [controls(false, true, false), -1],
  ] as const) {
    const flight = createFlight(latLonToVector(0, 0), new Vector3(0, 1, 0));
    const before = computeBearing(flight.position, flight.heading);
    advanceFlight(flight, input, 0.05);
    const after = computeBearing(flight.position, flight.heading);
    assert.ok(angleDiff(after, before) * sign > 0, `${before} -> ${after}`);
  }
});
```

### `tests/compass.test.ts` (AC14–AC18, AC21, AC22)

```ts
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { advanceFlight, createFlight, latLonToVector } from "../src/flight.ts";
import { createCompass, smoothAngle } from "../src/compass.ts";

const rad = (deg: number) => (deg * Math.PI) / 180;
const controls = (forward: boolean, left = false, right = false) => ({
  forward,
  left,
  right,
});
const fakeRose = () => ({ style: { transform: "" } });
const cssAngle = (rose: { style: { transform: string } }) => {
  const match = /rotate\((-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)deg\)/.exec(
    rose.style.transform,
  );
  assert.ok(match, `nem rotate(): ${rose.style.transform}`);
  return Number(match[1]);
};
const mod360 = (deg: number) => ((deg % 360) + 360) % 360;
const closeDeg = (actual: number, expected: number, epsilon = 1e-6) => {
  const d = mod360(actual - expected);
  assert.ok(Math.min(d, 360 - d) < epsilon, `${actual}° != ${expected}°`);
};
const equatorFlight = (heading: Vector3) =>
  createFlight(latLonToVector(0, 0), heading);

test("AC14: a skála a rövidebb úton lépi át a 0°/360° határt", () => {
  const up = smoothAngle(rad(350), rad(10), 1 / 60);
  assert.ok(up > rad(350) && up < rad(370), `${up}`);
  const down = smoothAngle(rad(10), rad(350), 1 / 60);
  assert.ok(down < rad(10) && down > rad(-10), `${down}`);
});

test("AC15: delta=0 helyben marad, 1 s alatt beér, egy képkocka nem lő túl", () => {
  assert.equal(smoothAngle(1, 2, 0), 1);
  assert.ok(Math.abs(smoothAngle(0, rad(90), 1) - rad(90)) < rad(1));
  for (const target of [rad(30), rad(-170), rad(179)]) {
    const next = smoothAngle(0, target, 0.05);
    assert.ok(Math.abs(next) <= Math.abs(target) + 1e-12);
    assert.equal(Math.sign(next), Math.sign(target));
  }
});

test("AC16: a felül álló égtáj a haladási iránynak felel meg", () => {
  // Egyenlítő, lon 0: észak +Y, kelet −Z.
  for (const [heading, expected] of [
    [new Vector3(0, 1, 0), 0], // N felül
    [new Vector3(0, 0, -1), 270], // E felül: rotate(−90deg)
    [new Vector3(0, -1, 0), 180], // S felül
    [new Vector3(0, 0, 1), 90], // W felül: rotate(−270deg)
  ] as const) {
    const rose = fakeRose();
    createCompass(rose).update(equatorFlight(heading.clone()), 0);
    closeDeg(cssAngle(rose), expected);
  }
});

test("AC17: pólusátlépéskor nincs ugrás és nincs NaN", () => {
  const flight = createFlight(latLonToVector(rad(80), 0), new Vector3(0, 1, 0));
  const rose = fakeRose();
  const compass = createCompass(rose);
  compass.update(flight, 0);
  let previous = cssAngle(rose);
  for (let i = 0; i < 600; i++) {
    advanceFlight(flight, controls(true), 1 / 60);
    compass.update(flight, 1 / 60);
    const angle = cssAngle(rose);
    assert.ok(Number.isFinite(angle), `frame ${i}`);
    assert.ok(Math.abs(angle - previous) < 30, `${i}: ${previous}→${angle}`);
    previous = angle;
  }
  assert.ok(flight.position.x < 0, "átrepült a póluson");
  closeDeg(previous, 180, 1); // a túloldalon délre halad
});

test("AC18: D-re óramutatóval ellentétesen, A-ra megegyezően forog", () => {
  for (const [input, sign] of [
    [controls(false, false, true), -1],
    [controls(false, true, false), 1],
  ] as const) {
    const flight = equatorFlight(new Vector3(0, 1, 0));
    const rose = fakeRose();
    const compass = createCompass(rose);
    compass.update(flight, 0);
    let previous = cssAngle(rose);
    for (let i = 0; i < 60; i++) {
      advanceFlight(flight, input, 1 / 60);
      compass.update(flight, 1 / 60);
      const angle = cssAngle(rose);
      assert.ok((angle - previous) * sign > 0, `${i}: ${previous}→${angle}`);
      previous = angle;
    }
  }
});

test("AC21: az update() képkockánként egyetlen style-írást végez", () => {
  let writes = 0;
  const style = {
    get transform() {
      return "";
    },
    set transform(_value: string) {
      writes++;
    },
  };
  const compass = createCompass({ style });
  writes = 0;
  const flight = equatorFlight(new Vector3(0, 1, 0));
  for (let i = 0; i < 10; i++) compass.update(flight, 1 / 60);
  assert.equal(writes, 10);
});

test("AC22: a fejlesztői dokumentáció leírja az iránytűt", () => {
  const doc = readFileSync(
    new URL("../docs/compass.md", import.meta.url),
    "utf8",
  );
  for (const term of [
    "computeBearing",
    "latLonToVector",
    "smoothAngle",
    "+Y",
    "pólus",
    "pointer-events",
    "50 px",
    "100 × 100 px",
  ])
    assert.ok(doc.includes(term), `hiányzik: ${term}`);
});
```

### `tests/compass-alloc.test.ts` (AC21, allokáció)

```ts
import { test, vi } from "vitest";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { createFlight, latLonToVector } from "../src/flight.ts";
import { createCompass } from "../src/compass.ts";

// Minden "three"-ből importált Vector3 példányosítást megszámol.
const counter = vi.hoisted(() => ({ vectors: 0 }));
vi.mock("three", async (importOriginal) => {
  const three = await importOriginal<typeof import("three")>();
  class CountingVector3 extends three.Vector3 {
    constructor(x?: number, y?: number, z?: number) {
      super(x, y, z);
      counter.vectors++;
    }
  }
  return { ...three, Vector3: CountingVector3 };
});

test("AC21: a compass.update() nem foglal új Vector3-at", () => {
  const flight = createFlight(latLonToVector(0.3, 0.4), new Vector3(0, 1, 0));
  const compass = createCompass({ style: { transform: "" } });
  compass.update(flight, 0);
  counter.vectors = 0;
  for (let i = 0; i < 100; i++) compass.update(flight, 1 / 60);
  assert.equal(counter.vectors, 0);
});
```

### `e2e/compass.e2e.ts` (AC1–AC6, AC19, AC21)

```ts
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 } });

type SmokeWindow = { __flightSmoke?: () => { frames: number } };
const frames = (page: Page) =>
  page.evaluate(
    () => (window as unknown as SmokeWindow).__flightSmoke?.().frames ?? 0,
  );
const ready = async (page: Page) => {
  expect((await page.goto("/"))?.ok()).toBe(true);
  await expect.poll(() => frames(page)).toBeGreaterThan(1);
};
const roseAngle = (page: Page) =>
  page.locator("#compass-rose").evaluate((element) => {
    const match = /rotate\((-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)deg\)/.exec(
      (element as SVGElement).style.transform,
    );
    return match ? Number(match[1]) : Number.NaN;
  });
const expectCorner = async (page: Page) => {
  const box = await page.locator("#compass").boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport).toBeTruthy();
  const right = viewport!.width - (box!.x + box!.width);
  const bottom = viewport!.height - (box!.y + box!.height);
  expect(Math.abs(right - 50)).toBeLessThanOrEqual(5);
  expect(Math.abs(bottom - 50)).toBeLessThanOrEqual(5);
};

test("AC1: az iránytű a jobb alsó sarokban, ~50 px-re látható", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator("#compass")).toBeVisible();
  await expectCorner(page);
});

test("AC2: legfeljebb ~100 × 100 px", async ({ page }) => {
  await ready(page);
  const box = await page.locator("#compass").boundingBox();
  expect(box!.width).toBeLessThanOrEqual(102);
  expect(box!.height).toBeLessThanOrEqual(102);
});

test("AC3: pontosan az N, E, S, W jelölések", async ({ page }) => {
  await ready(page);
  const labels = await page.locator("#compass text").allTextContents();
  expect(labels.map((label) => label.trim()).sort()).toEqual([
    "E",
    "N",
    "S",
    "W",
  ]);
});

test("AC4: nem fogja el az egérműveleteket", async ({ page }) => {
  await ready(page);
  const result = await page.evaluate(() => {
    const compass = document.querySelector("#compass")!;
    const all = [compass, ...compass.querySelectorAll("*")];
    const rect = compass.getBoundingClientRect();
    const hit = document.elementFromPoint(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
    );
    return {
      events: [...new Set(all.map((e) => getComputedStyle(e).pointerEvents))],
      hitInside: !!hit?.closest("#compass"),
      hitTag: hit?.tagName,
    };
  });
  expect(result.events).toEqual(["none"]);
  expect(result.hitInside).toBe(false);
  expect(result.hitTag).toBe("CANVAS");
});

test("AC5: átméretezés után is a sarokban marad", async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 800, height: 600 });
  await expectCorner(page);
  await page.setViewportSize({ width: 1600, height: 900 });
  await expectCorner(page);
});

test("AC6, AC19: D alatt a skála képkockánként forog, a jelölő áll", async ({
  page,
}) => {
  await ready(page);
  const marker = page.locator("#compass-marker");
  const markerBox = await marker.boundingBox();
  const start = await roseAngle(page);
  expect(Number.isFinite(start)).toBe(true);
  await page.keyboard.down("d");
  // Jobbra forduláskor a CSS-szög csökken (óramutatóval ellentétes forgás).
  await expect.poll(() => roseAngle(page)).toBeLessThan(start - 5);
  expect(await marker.boundingBox()).toEqual(markerBox);
  const mid = await roseAngle(page);
  await expect.poll(() => roseAngle(page)).toBeLessThan(mid);
  expect(await marker.boundingBox()).toEqual(markerBox);
  await page.keyboard.up("d");
});

test("AC21: az iránytű mellett a renderelés folyamatos", async ({ page }) => {
  await ready(page);
  const before = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(before + 10);
});
```

Ellenőrzés:

```sh
npx vitest run tests/flight.test.ts tests/compass.test.ts tests/compass-alloc.test.ts   # piros: hiányzó exportok/modul
npx playwright test e2e/compass.e2e.ts                                                  # piros: nincs #compass
npx prettier --check tests/flight.test.ts tests/compass.test.ts tests/compass-alloc.test.ts e2e/compass.e2e.ts
npx eslint tests/flight.test.ts tests/compass.test.ts tests/compass-alloc.test.ts e2e/compass.e2e.ts
```

## 2. Szögszámítás: `src/flight.ts` — kész

- Fájl: `src/flight.ts`.
- Változás:
  - Új `latLonToVector(lat, lon)`, a `start()`-ban lévő kezdőpont-képlet
    kiemelése.
  - Új `computeBearing(position, heading, fallback = 0)` a rögzített
    szerződés szerint. Az északot a +Y tengely érintősíkra vetítésével kapja,
    a keletet `north × position` adja, az eredmény `atan2`. A [0, 2π)
    normalizálás után a 2π-re kerekedő értéket 0-ra állítja. Modulszintű
    segédvektorokat használ, így nem foglal memóriát, és a bemeneteket nem
    módosítja. A küszöb alatt a `fallback`-et adja vissza.
  - Exportált `POLE_EPSILON`.
  - Magyar JSDoc kommentek (cél, bemenet, visszatérési érték).
- A `Flight`, `advanceFlight()`, `turnRate()`, `updateBank()`,
  `createFlight()` és `dissipateClouds()` **nem változik**.
- AC: AC7, AC8, AC9, AC10, AC11, AC12, AC13.
- Unit tesztek (`tests/flight.test.ts`):
  - „latLonToVector egységvektort ad”: `lat 33°, lon −71°` → a hossz 1 ± 1e-12.
  - „computeBearing nem érintősíkbeli headinget is kezel”: északi heading +
    0,01·position az Egyenlítőn → 0 ± 1e-9.
  - „computeBearing közel 2π-nél 0-t ad”: északi heading, amelyet −1e-17
    rad-dal fordítottunk → `bearing ∈ [0, 2π)`.
- Piros → zöld: AC7–AC13 és a három unit teszt zöld. A meglévő 8
  `flight.test.ts` teszt zöld marad.
- Ellenőrzés: `npx vitest run tests/flight.test.ts`,
  `npx eslint src/flight.ts tests/flight.test.ts`,
  `npx prettier --check src/flight.ts tests/flight.test.ts`,
  `npm run typecheck`.

## 3. Iránytű-logika: `src/compass.ts` és coverage (**magas kockázat**) — kész

- Fájlok: új `src/compass.ts`; `vitest.config.ts` (a coverage `include`
  kiegészül a `src/compass.ts`-sel).
- Változás:
  - `smoothAngle()` a rögzített szerződés szerint: rövidebb út (−π, π], az
    exponenciális tényező az `updateBank()` mintáját követi.
  - `createCompass(rose)` egy zárványban tárolja a legutóbbi bearinget (ez a
    pólus-fallback) és a kijelzett szöget. Az első `update()` simítás nélkül
    a célra áll, a következők simítanak. Minden hívás pontosan egyszer írja
    a `rose.style.transform`-ot, új `Vector3` létrehozása nélkül.
  - Fájl- és függvényszintű kommentek.
- AC: AC14, AC15, AC16, AC17, AC18, AC21 (Vitest rész).
- Unit tesztek (`tests/compass.test.ts`):
  - „smoothAngle pontos célnál stabil”: `(1, 1, 0.05)` → 1.
  - „smoothAngle ±π-nél véges”: `(0, π, 0.05)` → véges, `|eredmény| ≤ π`.
  - „createCompass pólus után megtartja az előző bearinget”: keletre
    haladás, majd `position = (0, 1, 0)` → a kijelzett szög változatlan
    (−90° körül).
- Kockázat: a coverage ratchet (lines 100 / branches 88). A `compass.ts`
  minden sorát és ágát (első képkocka, pólus-fallback) teszt fedi.
- Piros → zöld: AC14–AC18, a két AC21 Vitest-teszt és a három unit teszt
  zöld.
- Ellenőrzés: `npx vitest run tests/compass.test.ts tests/compass-alloc.test.ts`,
  `npm run test:coverage` (a küszöb teljesül),
  `npx eslint src/compass.ts vitest.config.ts`,
  `npx prettier --check src/compass.ts vitest.config.ts`, `npm run typecheck`.

## 4. HUD markup és stílus: `index.html`, `src/style.css` — kész

- Fájlok: `index.html`, `src/style.css`.
- Változás:
  - `index.html`: az `#app` után `<svg id="compass" viewBox=…
aria-hidden="true">`. Benne egy `#compass-rose` `<g>`, amely tartalmazza
    a kört és a négy `<text>` elemet (`N` felül, `E` jobbra, `S` lent, `W`
    balra), valamint egy rögzített `#compass-marker` háromszög a tetején, a
    rózsán kívül.
  - `src/style.css`: `#compass` `position: fixed`, `right`/`bottom` és
    méret CSS-változóból (`--compass-offset: 50px`, `--compass-size:
100px`). A `#compass` és minden leszármazottja `pointer-events: none`.
    A `#compass-rose` `transform-box: fill-box; transform-origin: center`
    beállítással a közepe körül forog. Félig átlátszó `#051d31`-alapú
    háttér, fehér `system-ui` betűk. A `#compass-rose` CSS-ben nem kap
    `transition`-t, mert a simítás JS-ben történik.
- AC: AC1, AC2, AC3, AC4, AC5 (e2e-ben zöld a 4. task után is, mert
  statikus markup). Az AC6/AC19 az 5. taskra vár.
- Ellenőrzés: `npx playwright test e2e/compass.e2e.ts -g "AC1|AC2|AC3|AC4|AC5"`,
  `npx prettier --check index.html src/style.css`.

## 5. Bekötés a ciklusba: `src/main.ts` — kész

- Fájl: `src/main.ts`.
- Változás:
  - A `start()` a kezdőpontot a `latLonToVector()`-ból veszi (ugyanaz a
    −30°, 26°).
  - `requiredElement("#compass-rose")`. A meglévő függvény `HTMLElement`-et
    ad vissza; a `style` mező SVG-n is működik, és a strukturális típus
    elfogadja.
  - `createCompass()` a `start()`-ban.
  - A `renderer.setAnimationLoop`-ban az `advanceFlight()` után
    `compass.update(flight, delta)`.
  - A kamera, a billenés, a trail és a felhők sorai **nem változnak**.
- AC: AC6, AC19, AC20, AC21 (e2e), valamint az AC1–AC5 újrafuttatása.
- Unit teszt: nincs új (a `main.ts` nincs a unit coverage-ben). A
  viselkedést az e2e AC-tesztek bizonyítják.
- Piros → zöld: az `e2e/compass.e2e.ts` minden tesztje és a meglévő
  `e2e/smoke.e2e.ts` zöld.
- Ellenőrzés: `npm run test:smoke`, `npx eslint src/main.ts`,
  `npx prettier --check src/main.ts`, `npm run typecheck`,
  `git diff -U0 main -- src/flight.ts | grep -E '^-[^-]'` (kimenet nélkül,
  azaz a `flight.ts`-ből nincs törölt sor),
  `git diff main -- src/main.ts` (átnézés: csak a kezdőpont, az import és a
  compass sorok változtak).

## 6. Dokumentáció, gráf, teljes ellenőrzés — kész

- Fájlok: új `docs/compass.md`; a `graphify-out/` frissítése.
- Változás: a `docs/compass.md` leírja a következőket:
  - működés és DOM-szerkezet;
  - a `computeBearing` képlete;
  - a `latLonToVector` és a +Y = észak bizonyítéka (SphereGeometry UV és
    `earth.png`);
  - a pólus-fallback;
  - a `smoothAngle` simítás és a `rate`;
  - pozíció és méret (50 px, 100 × 100 px, CSS-változók);
  - `pointer-events: none`;
  - a tesztek helye.
- AC: AC22, AC20 (teljes regresszió).
- Ellenőrzés: `graphify update .`, `npm run lint`, `npm run format:check`,
  `npm run typecheck`, `npm test`, `npm run test:coverage`,
  `npm run test:smoke`, `npm run build`.

## 7. Fokszámok és színek (utólagos kérés) — kész

- Fájlok: `index.html`, `src/style.css`, `docs/compass.md`.
- Változás: fokszámok 30°-onként a forgó skálán, piros `N`, sárga jelölő.
- AC: AC23, AC24 (`e2e/compass.e2e.ts`). Az AC3 teszt csak az égtájakat nézi.

## 8. Valósághű megjelenés tok-képpel (utólagos kérés) — kész

- Fájlok: `public/compass-case.webp` (új), `index.html`, `src/style.css`,
  `docs/compass.md`, `tests/compass.test.ts` (csak a dokumentált méret).
- Változás: álló fémtok, rajta forgó papír számlap beosztással és tűvel, üveg,
  sárga jelölő. A méret 100 px helyett 160 px. A `src/compass.ts` nem változik.
- AC: AC2, AC24 (módosult), AC25, AC26 (`e2e/compass.e2e.ts`).

## 9. Álló számlap, forgó tű (utólagos kérés) — kész

- Fájlok: `src/compass.ts`, `src/main.ts` (elem-azonosító), `index.html`,
  `src/style.css`, `docs/compass.md`, `tests/compass.test.ts`.
- Változás: a számlap áll, a tű `rotate(bearing)`-gel forog, a sárga jelölő
  megszűnt. Ez felülírja a korábbi taskok forgó skáláját és `rotate(−bearing)`
  előjelét.
- AC: AC6, AC16, AC18, AC19, AC24, AC26 (módosult).

## 10. Nagyítástól független méret (utólagos kérés) — kész

- Fájlok: `src/style.css`, `docs/compass.md`, `tests/compass.test.ts` (csak a
  dokumentált méret).
- Változás: a méret és a távolság px helyett vmin.
- AC: AC1, AC2, AC5 (módosult), AC27 (`e2e/compass.e2e.ts`).

## 11. Élethű iránytű: együtt forgó számlap és tű (utólagos kérés) — kész

- Fájlok: `src/compass.ts`, `src/main.ts`, `index.html`, `src/style.css`,
  `docs/compass.md`, `tests/compass.test.ts`.
- Változás: a számlap és a tű együtt forog `rotate(−bearing)`-gel, a piros vég
  északra mutat, külön jelölő nincs. Ez a 9. task működését váltja le.
- AC: AC6, AC16, AC18, AC19, AC23, AC26 (módosult).

## 12. Modern, fekete kivitel (utólagos kérés) — kész

- Fájlok: `public/compass-case.webp` (új kép), `index.html`, `src/style.css`,
  `docs/compass.md`.
- Változás: fekete tok és számlap, fehér fokszámok 20°-onként, zöld égtájak,
  mellékégtájak, piros-fehér tű. A forgatás logikája nem változik.
- AC: AC2, AC3, AC23, AC24, AC26 (módosult), AC28 (`e2e/compass.e2e.ts`).

## 13. Vízszintes iránytűszalag (utólagos kérés) — kész

- Fájlok: `src/compass.ts`, `src/main.ts` (elem-azonosító), `index.html`,
  `src/style.css`, `docs/compass.md`, `tests/compass.test.ts`;
  `public/compass-case.webp` törölve.
- Változás: a kerek iránytű helyett vízszintes szalag, amely
  `translateX(−bearing)`-gel csúszik az álló mutató alatt. A 7–9. és a 11–12.
  task megjelenését váltja le; a szögszámítás és a simítás nem változik.
- AC: AC2, AC6, AC16, AC18, AC19, AC23–AC26, AC28 (módosult).

## 14. Elhelyezés felül, középen (utólagos kérés) — kész

- Fájlok: `src/style.css`, `docs/compass.md`, `README.md`.
- Változás: az iránytű a jobb alsó sarokból felülre, középre került.
- AC: AC1, AC5 (módosult, `e2e/compass.e2e.ts`).

## 15. Kerek iránytű középen repülővel (utólagos kérés) — kész

- Fájlok: `public/compass-plane.webp` (új), `public/compass-case.webp`
  (visszaállítva), `index.html`, `src/style.css`, `src/compass.ts`,
  `docs/compass.md`, `e2e/compass.e2e.ts`.
- Változás: a 13–14. task szalagja helyett visszatér a 12. task kerek, fekete
  iránytűje a jobb alsó sarokba. A tű helyén álló, felfelé néző repülő van, a
  számlap forog mögötte.
- AC: AC26 (módosult); a 13–14. taskban módosult AC-k a 12. task szerintiek.

## 16. A repülő a számlappal együtt forog (utólagos kérés) — kész

- Fájlok: `index.html`, `src/compass.ts` (csak megjegyzés), `docs/compass.md`.
- Változás: a `#compass-plane` a `#compass-rose` része lett, így az orra mindig
  északra mutat. Ez a 15. task álló repülőjét váltja le.
- AC: AC26 (módosult, `e2e/compass.e2e.ts`).

## 17. Négyzetes műszerház (utólagos kérés) — kész

- Fájlok: `public/compass-case.webp` (új kép), `index.html`, `src/style.css`,
  `docs/compass.md`.
- Változás: a kerek tok helyett négyzetes, csavaros műszerház. A vonalkák a
  ház külső gyűrűjére, a fokszámok azon belülre kerültek. A forgatás nem
  változik.
- AC: AC2 (módosult), AC25 (`e2e/compass.e2e.ts`).

## Lefedettség

| AC   | Task | Teszt                                                                   |
| ---- | ---- | ----------------------------------------------------------------------- |
| AC1  | 4, 5 | `e2e/compass.e2e.ts` › AC1                                              |
| AC2  | 4    | `e2e/compass.e2e.ts` › AC2                                              |
| AC3  | 4    | `e2e/compass.e2e.ts` › AC3                                              |
| AC4  | 4    | `e2e/compass.e2e.ts` › AC4                                              |
| AC5  | 4    | `e2e/compass.e2e.ts` › AC5                                              |
| AC6  | 5    | `e2e/compass.e2e.ts` › AC6, AC19                                        |
| AC7  | 2    | `tests/flight.test.ts` › AC7                                            |
| AC8  | 2    | `tests/flight.test.ts` › AC8                                            |
| AC9  | 2    | `tests/flight.test.ts` › AC9                                            |
| AC10 | 2    | `tests/flight.test.ts` › AC10                                           |
| AC11 | 2    | `tests/flight.test.ts` › AC11                                           |
| AC12 | 2    | `tests/flight.test.ts` › AC12                                           |
| AC13 | 2    | `tests/flight.test.ts` › AC13                                           |
| AC14 | 3    | `tests/compass.test.ts` › AC14                                          |
| AC15 | 3    | `tests/compass.test.ts` › AC15                                          |
| AC16 | 3    | `tests/compass.test.ts` › AC16                                          |
| AC17 | 3    | `tests/compass.test.ts` › AC17                                          |
| AC18 | 3    | `tests/compass.test.ts` › AC18 (+ e2e AC6, AC19 a D irányra)            |
| AC19 | 5    | `e2e/compass.e2e.ts` › AC6, AC19                                        |
| AC20 | 5, 6 | meglévő `tests/*.test.ts` + `e2e/smoke.e2e.ts` változatlanul zöld; diff |
| AC21 | 3, 5 | `tests/compass.test.ts` › AC21; `tests/compass-alloc.test.ts`; e2e AC21 |
| AC22 | 6    | `tests/compass.test.ts` › AC22; `npm run lint/format:check/typecheck`   |
| AC23 | 7    | `e2e/compass.e2e.ts` › AC23                                             |
| AC24 | 7    | `e2e/compass.e2e.ts` › AC24                                             |
| AC25 | 8    | `e2e/compass.e2e.ts` › AC25                                             |
| AC26 | 16   | `e2e/compass.e2e.ts` › AC26                                             |
| AC27 | 10   | `e2e/compass.e2e.ts` › AC27                                             |
| AC28 | 12   | `e2e/compass.e2e.ts` › AC28                                             |

## Graphify queries

- Task 1: `graphify explain "flight.test.ts"`, `graphify explain "smoke.e2e.ts"`
- Task 2: `graphify query "Flight heading position advanceFlight"`,
  `graphify explain "createFlight()"`
- Task 3: `graphify query "updateBank turnRate"`,
  `graphify query "vitest coverage thresholds"`
- Task 4: `graphify query "index.html style.css"`
- Task 5: `graphify path "src/main.ts::start()" "advanceFlight()"`,
  `graphify explain "start()"`
- Task 6: `graphify query "docs"`
