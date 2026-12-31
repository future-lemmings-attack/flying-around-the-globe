Spec: plan/spec/KAN-38-render-terrain-elevation/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-38 megvalósítás: Render Terrain Elevation

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, a legnagyobb god node. A „surface” és a
  „terrain” szakasz, a két árnyékrendszer sugárfüggvénye és a smoke-állapot változik.
- `src/scale.ts`: **magas kockázat**, szinte minden modul használja. Csak egy új konstans
  kerül bele, a meglévő értékek maradnak.
- `src/earth/createEarth.ts`: egyetlen hívója a `start()`. A hívási módja marad, ezért a
  KAN-37 tesztjei változtatás nélkül őrzik a sík felszín színeit.
- `src/earth/material.ts` és a shaderek: egyetlen használójuk a `createEarth()`. A
  `material.ts` a fény irányát a `SHADOW_CONFIG`-ból veszi, ez új, egyirányú függőség.
- `createAircraftShadow()` és `createCloudShadows()`: **magas kockázat**, sok teszt
  használja őket. A kódjuk nem változik, csak a `start()` ad át más függvényt.
- `src/earth/graphicsProbe.ts`, `createProbeScene()`: egyetlen hívója a `measureFrameTimes()`.

## Szabályok

- Kódkeresés előtt `graphify query`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Az új kódhoz angol komment kell (cél, bemenet,
  visszatérési érték). A `docs/` angol. Új függőség nem kell. Commit csak kérésre.
- Playwright egyszerre csak egy példányban fusson.

## Rögzített interfészek

| Hely                    | Név                               | Szerep                                                                                      |
| ----------------------- | --------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/earth/terrain.ts`  | `createGlobeGeometry()`           | sima gömb, 512 × 256 szegmens; a játék és a grafikai mérés is ezt használja                 |
| `src/earth/terrain.ts`  | `raiseTerrain(geometry, samples)` | kiemeli a csúcsokat, frissíti a normálvektorokat; visszaadja a `surfaceRadius(direction)`-t |
| `src/scale.ts`          | `TERRAIN_HEIGHT`                  | a 65 535-ös minta magassága, `RADIUS * 0.03`                                                |
| `src/earth/material.ts` | `RELIEF_STRENGTH`                 | az árnyalás erőssége; a valódi képen hangolva 1,8                                           |
| `__flightSmoke()`       | `surfaceHeight`, `shadowAltitude` | a gép alatti felszín és a gép árnyéka a gömb sugara felett                                  |

## 1. AC-tesztek — kész

**Fájlok:** `tests/terrain.test.ts` (új), `e2e/terrain.e2e.ts` (új), `tests/docs.test.ts`.

**Változás:** a lenti kód kerül be. **Kritériumok:** AC1–AC8, AC10, AC11.

**Piros:** minden Vitest-teszt (hiányzó `terrain.ts`), a böngészős AC5 első tesztje, AC6, AC8,
AC10, valamint a dokumentáció tesztje. **Kezdettől zöld őr:** a hibás hosszú fájl „Retry”
gombja (AC5), a meglévő `KAN-37 AC6` (AC9) és a `KAN-37 AC1` (AC6, sík felszín).

**Ellenőrzés:** `npx vitest run tests/terrain.test.ts tests/docs.test.ts`,
`npx playwright test e2e/terrain.e2e.ts`. A `npm run typecheck` a 2. feladatig hibás.

### `tests/terrain.test.ts`

```ts
// The terrain: which sample raises which vertex, closed poles and date line, and the
// height that the game asks for. See docs/terrain.md.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "vitest";
import {
  DoubleSide,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Scene,
  Vector3,
} from "three";
import type { BufferGeometry } from "three";
import { createClouds } from "../src/clouds.ts";
import { createCloudShadows } from "../src/cloudShadow.ts";
import { createGlobeGeometry, raiseTerrain } from "../src/earth/terrain.ts";
import { latLonToVector } from "../src/flight.ts";
import { createManeuvers } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { ALTITUDE, FLIGHT_ALTITUDE, RADIUS } from "../src/scale.ts";
import { createAircraftShadow } from "../src/shadows.ts";

const COLUMNS = 513;
const ROWS = 257;
/** Height of the largest sample, 65535, in scene units. */
const FULL = 0.3;
/** The developer's copy of the package; CI does not have it. */
const realTerrain = "local-assets/earth-v1.3.0/terrain.bin";

/** The message is made only for a failure, because some tests check every vertex. */
function close(actual: number, expected: number, epsilon = 1e-5) {
  if (!(Math.abs(actual - expected) < epsilon))
    assert.fail(`${actual} != ${expected}`);
}
const place = (lat: number, lon: number) =>
  latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon));
/** The place of a sample: row 0 is the north pole, column 0 is 180° W. */
const samplePlace = (row: number, column: number) =>
  place(90 - (row * 180) / 256, (column * 360) / 512 - 180);
const vertex = (
  geometry: BufferGeometry,
  name: "position" | "normal",
  row: number,
  column: number,
) =>
  new Vector3().fromBufferAttribute(
    geometry.getAttribute(name),
    row * COLUMNS + column,
  );

/** Creates a globe. Input: the sample of each row and column. */
function globe(sample: (row: number, column: number) => number) {
  const samples = Uint16Array.from({ length: COLUMNS * ROWS }, (_, i) =>
    sample(Math.floor(i / COLUMNS), i % COLUMNS),
  );
  const geometry = createGlobeGeometry();
  return { geometry, surfaceRadius: raiseTerrain(geometry, samples) };
}
/** Uneven everywhere, also along the poles and between the two edges. */
const rough = (row: number, column: number) =>
  (row * 7919 + column * 104_729 + row * column * 31) % 65_536;

test("AC1: every sample raises the vertex at its own place", () => {
  // One sample on each side of the equator and of Greenwich, and one on both.
  const peaks = [
    [40, 90],
    [100, 300],
    [128, 256],
    [210, 400],
  ];
  const { geometry } = globe((r, c) =>
    peaks.some(([row, column]) => r === row && c === column) ? 65_535 : 0,
  );
  const positions = geometry.getAttribute("position");
  assert.equal(positions.count, 131_841);
  // One triangle in each cell of the two pole rows, two in the others.
  assert.equal(geometry.index?.count, 3 * (2 * 512 * 256 - 2 * 512));
  const raised: number[] = [];
  const point = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    const radius = point.fromBufferAttribute(positions, i).length();
    if (radius > RADIUS + 1e-4) raised.push(i);
    else close(radius, RADIUS);
  }
  assert.deepEqual(
    raised,
    peaks.map(([row, column]) => row * COLUMNS + column),
  );
  for (const [row, column] of peaks) {
    const peak = vertex(geometry, "position", row, column);
    close(peak.length(), RADIUS + FULL);
    close(peak.normalize().distanceTo(samplePlace(row, column)), 0);
  }
});

test("AC2: the normals follow the slopes and have unit length", () => {
  const { geometry } = globe((r, c) => (r === 100 && c === 300 ? 65_535 : 0));
  const normals = geometry.getAttribute("normal");
  const normal = new Vector3();
  for (let i = 0; i < normals.count; i++)
    close(normal.fromBufferAttribute(normals, i).length(), 1);
  const tilt = (row: number, column: number) =>
    vertex(geometry, "normal", row, column).angleTo(samplePlace(row, column));
  // The neighbours lean away from the peak, a distant vertex does not lean.
  assert.ok(tilt(100, 301) > 0.3, `${tilt(100, 301)}`);
  assert.ok(tilt(101, 300) > 0.3, `${tilt(101, 300)}`);
  assert.ok(tilt(150, 100) < 0.01);
  const away = samplePlace(100, 301).sub(samplePlace(100, 300));
  assert.ok(vertex(geometry, "normal", 100, 301).dot(away) > 0);
});

test("AC2: the poles and the date line are closed even with uneven data", () => {
  const { geometry } = globe(rough);
  for (const name of ["position", "normal"] as const) {
    for (let row = 0; row < ROWS; row++)
      close(
        vertex(geometry, name, row, 0).distanceTo(
          vertex(geometry, name, row, COLUMNS - 1),
        ),
        0,
      );
    for (const row of [0, ROWS - 1])
      for (let column = 1; column < COLUMNS; column++)
        close(
          vertex(geometry, name, row, column).distanceTo(
            vertex(geometry, name, row, 0),
          ),
          0,
        );
  }
  for (const row of [0, 128, ROWS - 1])
    close(vertex(geometry, "normal", row, 0).length(), 1);
});

test("AC3: samples of 0 stay exactly at sea level", () => {
  const { geometry, surfaceRadius } = globe((_, c) => (c < 200 ? 0 : 30_000));
  close(vertex(geometry, "position", 128, 100).length(), RADIUS);
  assert.equal(surfaceRadius(place(0, -150)), RADIUS);
});

test.skipIf(!existsSync(realTerrain))(
  "AC3: the Himalaya rises and the open ocean is flat in the real data",
  () => {
    const data = readFileSync(realTerrain);
    const { surfaceRadius } = globe((r, c) =>
      data.readUInt16LE((r * COLUMNS + c) * 2),
    );
    const height = (lat: number, lon: number) =>
      surfaceRadius(place(lat, lon)) - RADIUS;
    const himalaya = height(28.8, 84.4);
    assert.ok(himalaya > 0.23 && himalaya < 0.25, `${himalaya}`);
    assert.equal(height(0, -150), 0);
    assert.equal(height(30, -40), 0);
  },
);

test("AC4: the asked height is the height of the drawn surface", () => {
  const { geometry, surfaceRadius } = globe(rough);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  const caster = new Raycaster();
  const directions: Vector3[] = [];
  // Evenly spread directions, then both sides of the date line, then the two poles.
  for (let i = 0; i < 1200; i++)
    directions.push(
      place(
        MathUtils.radToDeg(Math.asin(((i + 0.5) / 1200) * 2 - 1)),
        ((i * 137.508) % 360) - 180,
      ),
    );
  for (let lat = -88.3; lat < 89; lat += 3.7)
    directions.push(place(lat, 179.99), place(lat, -179.99));
  for (let lon = -171.3; lon < 180; lon += 13.1)
    for (const lat of [89.99, 89.6, -89.6, -89.99])
      directions.push(place(lat, lon));
  for (const direction of directions) {
    caster.set(new Vector3(), direction);
    // Only the cells around the direction are tested, because the mesh is large.
    const { x, y, z } = direction;
    const middle = Math.floor((Math.acos(y) / Math.PI) * 256);
    const column = Math.floor((Math.atan2(-z, x) / Math.PI + 1) * 256);
    const hits = [middle - 1, middle, middle + 1]
      .filter((row) => row >= 0 && row < 256)
      .flatMap((row) => {
        // The cells at the poles have one triangle, the others two.
        const size = row === 0 || row === 255 ? 3 : 6;
        const start = row === 0 ? 0 : 3 * (512 + (row - 1) * 1024);
        geometry.setDrawRange(start + Math.max(column - 1, 0) * size, 3 * size);
        return caster.intersectObject(mesh);
      });
    const [hit] = hits;
    assert.ok(hit, `no surface at ${direction.toArray().join()}`);
    close(surfaceRadius(direction), hit.distance, 0.003);
  }
});

test("AC4: the poles and the date line have one finite height", () => {
  const { geometry, surfaceRadius } = globe(rough);
  for (const [row, direction] of [
    [0, new Vector3(0, 1, 0)],
    [256, new Vector3(0, -1, 0)],
    [128, new Vector3(-1, 0, 0)],
    [128, new Vector3(-1, 0, -0)],
  ] as const) {
    const before = direction.clone();
    close(
      surfaceRadius(direction),
      vertex(geometry, "position", row, 0).length(),
    );
    assert.deepEqual(direction, before);
  }
  // Rounding may make a unit vector a little longer than 1.
  assert.ok(Number.isFinite(surfaceRadius(new Vector3(0, 1 + 1e-12, 0))));
});

test("a wrong number of samples is refused with both numbers", () => {
  assert.throws(
    () => raiseTerrain(createGlobeGeometry(), new Uint16Array(10)),
    /131841.*10/,
  );
});

/** The plane on its path above the place where +X is up. */
function placedPlane() {
  const plane = createPlane();
  const up = new Vector3(1, 0, 0);
  const heading = new Vector3(0, 1, 0);
  plane.group.position.copy(up).multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
  plane.group.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(
      new Vector3().crossVectors(up, heading),
      up,
      heading,
    ),
  );
  return plane;
}

test("AC7: the plane stays above the highest possible terrain in a roll", () => {
  const { surfaceRadius } = globe(() => 65_535);
  close(surfaceRadius(new Vector3(1, 0, 0)), RADIUS + FULL);
  const plane = placedPlane();
  const point = new Vector3();
  for (const bank of [-0.448, 0, 0.448]) {
    const maneuvers = createManeuvers();
    maneuvers.start();
    while (maneuvers.active) maneuvers.update(1 / 20);
    maneuvers.start();
    assert.equal(maneuvers.active, "roll");
    // The first round is the level flight.
    for (let level = true; level || maneuvers.active; level = false) {
      plane.update(maneuvers, bank, 0);
      plane.group.updateWorldMatrix(true, true);
      for (const mesh of [plane.body, plane.propeller]) {
        const positions = mesh.geometry.getAttribute("position");
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i);
          const radius = point.applyMatrix4(mesh.matrixWorld).length();
          assert.ok(radius > RADIUS + FULL, `${radius}`);
        }
      }
      maneuvers.update(1 / 20);
    }
  }
});

test("AC8: the shadows lie 0.08 above a plateau", () => {
  // 24030 is 0.11 units, the height of the start in southern Africa.
  const { surfaceRadius } = globe(() => 24_030);
  const scene = new Scene();
  const plane = placedPlane();
  const maneuvers = createManeuvers();
  plane.update(maneuvers, 0, 0);
  const shadow = createAircraftShadow(scene, plane.group, surfaceRadius);
  shadow.update(maneuvers, 0, plane.model);
  close(shadow.group.position.length(), RADIUS + 0.11 + 0.08, 1e-4);

  const system = createClouds(scene, RADIUS, ALTITUDE, new Vector3(1, 0, 0));
  system.update(0, 0);
  createCloudShadows(
    scene,
    system.clouds,
    system.meshes,
    surfaceRadius,
  ).update();
  const shadows = scene.children.at(-1)!.children;
  assert.equal(shadows.length, 240);
  for (const { position } of shadows)
    close(position.length(), RADIUS + 0.11 + 0.08, 1e-4);
});
```

### `e2e/terrain.e2e.ts`

```ts
// The terrain in the browser: its shading, the shadows on it, the loading screen and the
// load of the graphics probe. See docs/terrain.md.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 360 } });

const realTerrain = join(
  fileURLToPath(new URL("..", import.meta.url)),
  "local-assets/earth-v1.3.0/terrain.bin",
);
/** A plateau of 0.11 units. With swapped bytes it would be 0.26 units high. */
const plateau = Buffer.alloc(513 * 257 * 2);
for (let i = 0; i < plateau.length; i += 2) plateau.writeUInt16LE(24_030, i);

interface TerrainState {
  frames: number;
  /** Heights above the sphere: the ground under the plane, and its shadow. */
  surfaceHeight: number;
  shadowAltitude: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => TerrainState }
      ).__flightSmoke?.() ?? null,
  );

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

type Rgb = [number, number, number];
interface Scenery {
  land: Rgb;
  ocean: Rgb;
  surface: Rgb;
  lakes: Rgb;
}
/**
 * Draws a globe with one-colour maps from above, without and with a hill whose middle is
 * at 30° S, 26° E, and reads two points: on the side of the light, which is opposite to
 * the direction of the shadows, and on the other side.
 * Input: the page, the maps and the height of the ground around the hill as a sample.
 */
const drawHill = (page: Page, scenery: Scenery, ground = 0) =>
  page.evaluate(
    async ({ scenery, ground }) => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts"],
        ...["/src/earth/terrain.ts", "/src/flight.ts", "/src/shadows.ts"],
      ];
      const [THREE, { createEarth }, terrain, { latLonToVector }, shadows] =
        (await Promise.all(paths.map((path) => import(path)))) as [
          typeof import("three"),
          typeof import("../src/earth/createEarth.ts"),
          typeof import("../src/earth/terrain.ts"),
          typeof import("../src/flight.ts"),
          typeof import("../src/shadows.ts"),
        ];
      const rad = THREE.MathUtils.degToRad;
      const middle = latLonToVector(rad(-30), rad(26));
      const size = 64;
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(size, size);
      const toShadow = shadows
        .calculateShadowOffset(middle, 1)
        .normalize()
        .multiplyScalar(0.5);

      const draw = (hill: number) => {
        const map = (color: number[], srgb: boolean) => {
          const data = new Uint8Array([...color, 255]);
          const texture = new THREE.DataTexture(data, 1, 1);
          if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
          texture.needsUpdate = true;
          return texture;
        };
        const earth = createEarth(
          {
            land: map(scenery.land, true),
            ocean: map(scenery.ocean, true),
            surface: map(scenery.surface, false),
            lakes: map(scenery.lakes, false),
          },
          1,
        );
        // A cone with a radius of one unit.
        const samples = Uint16Array.from({ length: 513 * 257 }, (_, i) => {
          const row = Math.floor(i / 513);
          const point = latLonToVector(
            rad(90 - (row * 180) / 256),
            rad(((i % 513) * 360) / 512 - 180),
          );
          const distance = 10 * point.angleTo(middle);
          return ground + hill * Math.max(0, 1 - distance);
        });
        terrain.raiseTerrain(earth.geometry, samples);
        const scene = new THREE.Scene();
        scene.add(earth);
        return [-1, 1].map((side) => {
          const place = middle
            .clone()
            .multiplyScalar(10)
            .addScaledVector(toShadow, side)
            .normalize();
          const camera = new THREE.OrthographicCamera(
            ...([-0.01, 0.01, 0.01, -0.01, 1, 30] as const),
          );
          camera.position.copy(place).multiplyScalar(20);
          camera.lookAt(0, 0, 0);
          renderer.render(scene, camera);
          const gl = renderer.getContext();
          const pixel = new Uint8Array(4);
          gl.readPixels(
            ...([size / 2, size / 2, 1, 1] as const),
            ...([gl.RGBA, gl.UNSIGNED_BYTE, pixel] as const),
          );
          return [...pixel.slice(0, 3)];
        });
      };
      const [flat] = draw(0);
      const [light, dark] = draw(40_000);
      return { flat, light, dark };
    },
    { scenery, ground },
  );
const difference = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

const land: Rgb = [160, 120, 80];
const ocean: Rgb = [20, 60, 160];
const none: Rgb = [0, 0, 0];
const full: Rgb = [255, 255, 255];

test("AC6: slopes are lit from the side opposite to the shadows", async ({
  page,
}) => {
  await openEmptyPage(page);
  const { flat, light, dark } = await drawHill(
    page,
    { land, ocean, surface: full, lakes: none },
    10_000,
  );
  // The flat plateau keeps the colour of the map.
  expect(difference(flat, land)).toBeLessThanOrEqual(2);
  for (let channel = 0; channel < 3; channel++) {
    expect(light[channel], `${light}`).toBeGreaterThan(flat[channel] + 5);
    expect(dark[channel], `${dark}`).toBeLessThan(flat[channel] - 5);
  }
});

for (const [water, maps] of [
  ["ocean", { surface: none, lakes: none }],
  ["lake", { surface: full, lakes: full }],
] as const)
  test(`AC6: a slope does not shade the ${water}`, async ({ page }) => {
    await openEmptyPage(page);
    const { flat, light, dark } = await drawHill(page, {
      ...{ land, ocean },
      ...maps,
    });
    if (water === "ocean")
      expect(difference(flat, ocean)).toBeLessThanOrEqual(2);
    expect(difference(light, flat)).toBeLessThanOrEqual(2);
    expect(difference(dark, flat)).toBeLessThanOrEqual(2);
  });

test("AC5: the terrain is ready before the first frame of the game", async ({
  page,
}) => {
  await page.route("**/terrain.bin", (route) =>
    route.fulfill({ body: plateau }),
  );
  await page.addInitScript(() => {
    // Every frame waits until the test releases it.
    const request = window.requestAnimationFrame.bind(window);
    const waiting: FrameRequestCallback[] = [];
    let held = true;
    window.requestAnimationFrame = (callback) =>
      held ? waiting.push(callback) : request(callback);
    Object.assign(window, {
      __release: () => {
        held = false;
        waiting.splice(0).forEach((callback) => request(callback));
      },
    });
  });
  await startGame(page);
  const loading = page.locator("#loading");
  await expect(loading.getByRole("status")).toContainText(
    "Getting ready for takeoff…",
  );
  await expect.poll(() => state(page)).not.toBeNull();
  await expect(loading).toBeVisible();
  const before = (await state(page))!;
  expect(before.frames).toBe(0);
  expect(before.surfaceHeight).toBeCloseTo(0.11, 4);

  await page.evaluate(() =>
    (window as unknown as { __release: () => void }).__release(),
  );
  await expect(loading).toBeHidden();
  // The game also gives the terrain to the shadow of the plane (AC8).
  const { shadowAltitude } = (await state(page))!;
  expect(shadowAltitude).toBeCloseTo(0.19, 3);
});

test("AC5: a terrain with a wrong length offers a retry", async ({ page }) => {
  await page.route("**/terrain.bin", (route) =>
    route.fulfill({ body: plateau.subarray(2) }),
  );
  await startGame(page);
  const loading = page.locator("#loading");
  await expect(loading.getByRole("status")).toHaveText(
    "Loading failed Could not load terrain.bin.",
  );
  await expect(loading.getByRole("button", { name: "Retry" })).toBeVisible();
  expect(await state(page)).toBeNull();
});

for (const source of ["plateau", "real terrain"] as const)
  test(`AC8: the shadow of the plane is visible at the start on the ${source}`, async ({
    page,
  }) => {
    test.skip(
      source === "real terrain" && !existsSync(realTerrain),
      "The Earth package is not installed.",
    );
    await page.route("**/terrain.bin", (route) =>
      route.fulfill(
        source === "plateau" ? { body: plateau } : { path: realTerrain },
      ),
    );
    await openEmptyPage(page);
    const pixels = await page.evaluate(async () => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts"],
        ...["/src/earth/terrain.ts", "/src/flight.ts", "/src/shadows.ts"],
        ...["/src/plane.ts", "/src/maneuvers.ts", "/src/earth/assets.ts"],
        "/src/scale.ts",
      ];
      const [
        THREE,
        { createEarth },
        { raiseTerrain },
        { latLonToVector },
        { createAircraftShadow },
        { createPlane },
        { createManeuvers },
        { createEarthLoader },
        { RADIUS, FLIGHT_ALTITUDE },
      ] = (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/terrain.ts"),
        typeof import("../src/flight.ts"),
        typeof import("../src/shadows.ts"),
        typeof import("../src/plane.ts"),
        typeof import("../src/maneuvers.ts"),
        typeof import("../src/earth/assets.ts"),
        typeof import("../src/scale.ts"),
      ];
      const layers = await createEarthLoader().load("1k");
      const earth = createEarth(layers, 1);
      // The colour does not matter here, only what covers what.
      earth.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const surfaceRadius = raiseTerrain(earth.geometry, layers.terrain);
      const scene = new THREE.Scene();
      scene.add(earth);
      const up = latLonToVector(
        THREE.MathUtils.degToRad(-30),
        THREE.MathUtils.degToRad(26),
      );
      const heading = new THREE.Vector3(0, 1, 0).projectOnPlane(up).normalize();
      const right = new THREE.Vector3().crossVectors(up, heading);
      const plane = createPlane();
      plane.group.position.copy(up).multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
      plane.group.quaternion.setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(right, up, heading),
      );
      const maneuvers = createManeuvers();
      plane.update(maneuvers, 0, 0);
      const count = (
        radius: (direction: import("three").Vector3) => number,
      ) => {
        const shadow = createAircraftShadow(scene, plane.group, radius);
        shadow.update(maneuvers, 0, plane.model);
        const size = 256;
        const renderer = new THREE.WebGLRenderer({ stencil: true });
        renderer.setSize(size, size);
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 30);
        camera.position.copy(up).multiplyScalar(20);
        camera.up.copy(heading);
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const data = new Uint8Array(size * size * 4);
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, data);
        shadow.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        let dark = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] < 250) dark++;
        return dark;
      };
      return {
        onTerrain: count(surfaceRadius),
        // Far above everything: the whole silhouette.
        whole: count((direction) => surfaceRadius(direction) + 0.1),
      };
    });
    expect(pixels.whole).toBeGreaterThan(500);
    expect(pixels.onTerrain / pixels.whole).toBeGreaterThan(0.9);
  });

test("AC10: the graphics probe draws a globe as detailed as the game", async ({
  page,
}) => {
  await openEmptyPage(page);
  const vertices = await page.evaluate(async () => {
    const paths = ["/src/earth/graphicsProbe.ts", "/@id/three"];
    const [{ measureFrameTimes }, THREE] = (await Promise.all(
      paths.map((path) => import(path)),
    )) as [
      typeof import("../src/earth/graphicsProbe.ts"),
      typeof import("three"),
    ];
    const renderer = new THREE.WebGLRenderer();
    const controller = new AbortController();
    const counts: number[] = [];
    renderer.render = (scene) => {
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh)
          counts.push(object.geometry.getAttribute("position").count);
      });
      controller.abort(new Error("seen"));
    };
    await measureFrameTimes(renderer, controller.signal).catch(() => {});
    return counts;
  });
  expect(vertices).toEqual([513 * 257]);
});
```

### `tests/docs.test.ts` (a fájl végére)

```ts
test("KAN-38 AC11: the terrain is documented", () => {
  const terrain = read("docs/terrain.md");
  for (const topic of [
    ...["raiseTerrain()", "createGlobeGeometry()", "terrain.bin", "513"],
    ...["north to south", "west to east", "TERRAIN_HEIGHT", "surfaceRadius"],
    ...["date line", "pole", "normals", "RELIEF_STRENGTH", "KAN-39"],
  ])
    assert.ok(terrain.includes(topic), topic);
  assert.doesNotMatch(terrain, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/terrain.md)"));
  assert.ok(read("docs/architecture.md").includes("src/earth/terrain.ts"));
  assert.ok(read("docs/scale.md").includes("TERRAIN_HEIGHT"));
  // Sentences that were true only until this change.
  assert.doesNotMatch(
    ["earth-surface", "loading-screen"]
      .map((name) => read(`docs/${name}.md`))
      .join("\n"),
    /The surface is smooth|the place of the terrain/,
  );
});
```

## 2. A domborzat hálója és lekérdezése — kész

**Fájlok:** `src/earth/terrain.ts` (új), `src/scale.ts`, `vitest.config.ts`,
`docs/COVERAGE.md`.

**Változás:**

- `TERRAIN_HEIGHT` a `scale.ts`-ben.
- `createGlobeGeometry()`: 512 × 256 szegmensű gömb, `RADIUS` sugárral.
- `raiseTerrain()`: ellenőrzi a minták számát; minden csúcsot sugárirányban mozgat; újraszámolja
  a normálvektorokat, majd a varrat két szélén és a pólusokon közössé teszi őket. A keleti
  oszlop a nyugati, a pólussor az első mintáját használja, a hálóban és a lekérdezésben is.
- `surfaceRadius(direction)`: a rácscella azon háromszögén interpolál, amelyet a
  `SphereGeometry` kirajzol. A pólus melletti cellákban csak egy háromszög van. Nem foglal
  memóriát.
- A modul bekerül a mért lefedettségbe.

**Kritériumok:** AC1, AC2, AC3, AC4, AC7, AC8 (Vitest).

**Tesztek:** a `tests/terrain.test.ts` minden tesztje pirosról zöldre vált. Köztük van a hibás
mintaszám egységtesztje: 10 minta → hiba a 131841 és a 10 számmal.

**Ellenőrzés:** `npx vitest run tests/terrain.test.ts tests/scale.test.ts tests/docs.test.ts`,
eslint és prettier a módosított fájlokon.

## 3. A gömb részletessége és az árnyalás — kész

**Fájlok:** `src/earth/createEarth.ts`, `src/earth/material.ts`,
`src/earth/shaders/earth.vert.glsl`, `src/earth/shaders/earth.frag.glsl`,
`src/earth/graphicsProbe.ts`.

**Változás:**

- A `createEarth()` és a `createProbeScene()` a `createGlobeGeometry()` hálóját használja.
- A vertex shader továbbadja a normálvektort és a helyi függőleges irányt.
- A fragment shader a normálvektor vízszintes, fény felé mutató részével világosít vagy sötétít.
  A fény iránya helyben számolódik a `SHADOW_CONFIG` azimutjából, az árnyékokkal ellentétes
  oldalról. Az erősség a szárazföld arányával szorzódik, tavon nulla. A pólusnál, ahol nincs
  északi irány, folytonosan nullára csökken.

**Kritériumok:** AC6, AC10.

**Tesztek:** `e2e/terrain.e2e.ts` AC6 (3 teszt) és AC10 pirosról zöldre; a meglévő
`e2e/earth.e2e.ts` végig zöld marad.

**Ellenőrzés:** `npx playwright test e2e/terrain.e2e.ts e2e/earth.e2e.ts`, `npm run typecheck`.

## 4. Bekötés az indulásba (magas kockázat) — kész

**Fájlok:** `src/main.ts`.

**Változás:**

- „surface”: a gömb és az anyag elkészül. „terrain”: `raiseTerrain()` fut, utána kerül a gömb a
  jelenetbe. Csomag nélkül a felszín sugara mindenhol `RADIUS`.
- A két árnyékrendszer a terep `surfaceRadius` függvényét kapja.
- Két új smoke-mező: `surfaceHeight`, `shadowAltitude`.

**Kritériumok:** AC5, AC8, AC9.

**Tesztek:** `e2e/terrain.e2e.ts` AC5 és AC8 zöld; `e2e/loading.e2e.ts` (`KAN-35`, `KAN-36`),
`e2e/scale.e2e.ts`, `e2e/smoke.e2e.ts` és az árnyékok böngészős tesztjei zöldek maradnak.

**Ellenőrzés:** a felsorolt Playwright-fájlok, `npm run typecheck`, eslint, prettier. Ezután kézi
képellenőrzés a valódi csomaggal: Himalája, kezdőpont, dátumválasztó, pólusok. Ha az árnyalás túl
gyenge vagy erős, csak a `RELIEF_STRENGTH` változik.

## 5. Fejlesztői dokumentáció (angol) — kész

**Fájlok:** `docs/terrain.md` (új), `README.md`, `docs/architecture.md`, `docs/earth-surface.md`,
`docs/scale.md`, `docs/shadows.md`, `docs/loading-screen.md`, `docs/graphics-quality.md`,
`docs/browser-tests.md`.

**Kritérium:** AC11. **Teszt:** `tests/docs.test.ts` `KAN-38 AC11` pirosról zöldre.

**Ellenőrzés:** `npx vitest run tests/docs.test.ts tests/quality.test.ts`, prettier.

## Lefedettség

| AC   | Feladat | Teszt                                                                       |
| ---- | ------- | --------------------------------------------------------------------------- |
| AC1  | 1, 2    | `terrain.test.ts` AC1; a bájtsorrend: `terrain.e2e.ts` AC5                  |
| AC2  | 1, 2    | `terrain.test.ts` AC2 (2 teszt)                                             |
| AC3  | 1, 2    | `terrain.test.ts` AC3 (szintetikus és valódi)                               |
| AC4  | 1, 2    | `terrain.test.ts` AC4 (2 teszt)                                             |
| AC5  | 1, 4    | `terrain.e2e.ts` AC5 (2 teszt); `loading.e2e.ts` `KAN-35 AC3`, `KAN-35 AC4` |
| AC6  | 1, 3    | `terrain.e2e.ts` AC6 (3 teszt); `earth.e2e.ts` `KAN-37 AC1`                 |
| AC7  | 1, 2    | `terrain.test.ts` AC7                                                       |
| AC8  | 1, 2, 4 | `terrain.test.ts` AC8; `terrain.e2e.ts` AC5 (bekötés) és AC8 (2 teszt)      |
| AC9  | 4       | `earth.e2e.ts` `KAN-37 AC6` (meglévő)                                       |
| AC10 | 1, 3    | `terrain.e2e.ts` AC10                                                       |
| AC11 | 1, 5    | `docs.test.ts` `KAN-38 AC11`                                                |

## Graphify queries

- 2: `graphify query "latLonToVector RADIUS scale.ts"`, `graphify explain "decodeTerrain()"`
- 3: `graphify explain "createEarthMaterial()"`, `graphify explain "createProbeScene()"`
- 4: `graphify query "createAircraftShadow createCloudShadows createEarth main.ts"`
- 5: `graphify query "Earth surface Loading screen Scale documentation"`
